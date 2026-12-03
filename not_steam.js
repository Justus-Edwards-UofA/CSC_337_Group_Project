var express = require('express')
var app = express()
var fs = require('fs')
var path = require('path')
var { MongoClient } = require('mongodb')
const crypto = require('crypto')

async function start() {
    var client = new MongoClient('mongodb://localhost:27017')
    await client.connect()
    var db = client.db('not_steamDB')
    var users = db.collection('users')
    var games = db.collection('games')
    var reviews = db.collection('reviews')
    await users.createIndex({ username: 1 }, { unique: true })
    await games.createIndex({ title: 1 }, { unique: true })
    await reviews.createIndex({ gameId: 1 })
    var sampleAccounts = [
        { username: 'admin', password: 'admin', usertype: 'admin' },
        { username: 'not ubisoft',  password: 'dev',   usertype: 'developer' },
        { username: 'alice', password: 'alice123', usertype: 'student' }
    ]
    for (var user of sampleAccounts) {
        var hashedPass = crypto.createHash('sha256').update(user.password).digest('hex')
        await users.updateOne(
            { username: user.username },
            { $setOnInsert: { username: user.username, password: hashedPass, usertype: user.usertype, library: [], games: [] } },
            { upsert: true }
        )
    }
    var sampleGames = [
        { title: 'Not Minecraft',  genre: 'Adventure', description: 'Mine of the craft.', price: 9.99, developer: 'not ubisoft' },
        { title: 'Not Call of Duty', genre: 'RPG',      description: 'What went wrong?',  price: 14.99, developer: 'not ubisoft' }
    ]
    for (var game of sampleGames) {
        await games.updateOne({ title: game.title }, { $setOnInsert: game }, { upsert: true })
    }
    console.log('Startup complete. Admin login: admin / admin, Developer login: not ubisoft / dev, User login: alice / alice123')
    await client.close()
}

start().catch(function (err) { console.error(err); process.exit(1) })

function requireLogin(req, res, next) {
    if (!req.session.username) {
        return res.status(401).send('Please log in')
    }
    next()
}

function requireAdmin(req, res, next) {
    if (!req.session.username) {
        return res.status(401).send('Please log in')
    }
    if (req.session.usertype!='admin') {
        return res.status(403).send('Access denied')
    }
    next()
}

function requireDeveloper(req, res, next) {
    if (!req.session.username) {
        return res.status(401).send('Please log in')
    }
    if (req.session.usertype!='developer') {
        return res.status(403).send('Access denied')
    }
    next()
}

//checks if a password is valid. Passwords must be at least 8 characters long, with at least one uppercase letter, one lowercase letter, and one number.
function checkPassword(password){
    var isValid = true
    if (password.length < 8) {
        isValid = false
    }
    if (!/[A-Z]/.test(password)) {
        isValid = false
    }
    if (!/[a-z]/.test(password)) {
        isValid = false
    }
    if (!/[0-9]/.test(password)) {
        isValid = false
    }
    return isValid
}

app.get('/login',(req,res)=>{
    res.sendFile(path.join(__dirname, 'login.html'))
})

app.get('/home', requireLogin, (req, res) => {
    if (req.session.usertype=='admin') {
        res.sendFile(path.join(__dirname, 'home_admin.html'))
    } 
    else if (req.session.usertype=='user') {
        res.sendFile(path.join(__dirname, 'home.html'))
    }
    else if (req.session.usertype=='developer') {
        res.sendFile(path.join(__dirname, 'home_developer.html'))
    }
})

app.get('/new_user',(req,res)=>{
    res.sendFile(path.join(__dirname, 'newUser.html'))
})

app.post('/login_action', express.urlencoded(), async (req, res) => {
    var user = await users.findOne({username: req.body.username})
    if (user==null) {
        return res.sendFile(path.join(__dirname, 'login_action_failure.html'))
    }
    var hashedPass = crypto.createHash('sha256').update(req.body.password).digest('hex')
    if (user.password==hashedPass) {
        req.session.username = user.username
        req.session.usertype = user.usertype
        res.redirect('/home')
    } 
    else {
        res.sendFile(path.join(__dirname, 'login_action_failure.html'))
    }
})

app.post('/new_user_action', express.urlencoded(), async (req, res) => {
    var user = await users.findOne({username: req.body.username})
    if (user==null) {
        if (!checkPassword(req.body.password)) {
            return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
        }
        if (req.body.password!=req.body.confirm_password) {
            return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
        }
        var hashedPass = crypto.createHash('sha256').update(req.body.password).digest('hex')
        await users.insertOne({ username: req.body.username, password: hashedPass, usertype: req.body.usertype })
        req.session.username = user.username
        req.session.usertype = user.usertype
        return res.redirect('/home')
    }
    return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
})

app.get('/edit_profile', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'edit_profile.html'))
})

app.post('/edit_profile_action', requireLogin, express.urlencoded(), async (req, res) => {
    if (!checkPassword(req.body.password)) {
        return res.sendFile(path.join(__dirname, 'edit_profile_action_failure.html'))
    }
    if (req.body.password!=req.body.confirm_password) {
        return res.sendFile(path.join(__dirname, 'edit_profile_action_failure.html'))
    }
    var user = await users.findOne({username: req.session.username})
    var target = await users.findOne({username: req.body.username})
    if (target!=null) {
        return res.sendFile(path.join(__dirname, 'edit_profile_action_failure.html'))
    }
    var hashedPass = crypto.createHash('sha256').update(req.body.password).digest('hex')
    await users.updateOne({username: req.session.username, password: hashedPass})
    req.session.username = user.username
    res.redirect('/home')
})

app.get('/library', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'library.html'))
})

app.get('/library_data', requireLogin, async (req, res) => {
    var user = await users.findOne({ username: req.session.username })
    var ownedGames = await games.find({ _id: { $in: user.library } }).toArray()
    res.json(ownedGames)
})

app.get('/store', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'store.html'))
})

app.get('/store_data', requireLogin, async (req, res) => {
    var allGames = await games.find({}).toArray()
    res.json(allGames)
})

app.get('/game/:id', requireLogin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        var page = `
        <!DOCTYPE html>
        <html>
            <head>
                <title>Not Steam ${game.title}</title>
                <script>
                    fetch('/reviews_data/${game._id}')
                    .then(function (res) { return res.json() })
                    .then(function (list) {
                    var ul = document.getElementById('reviewList')
                    if (list.length==0) {
                        ul.textContent = 'No reviews yet.'
                        return
                    }
                    for (var i=0; i<list.length;i++) {
                        var li1 = document.createElement('li')
                        var li2 = document.createElement('li')
                        li1.textContent = list[i].type
                        li2.textContent = list[i].username + ': ' + list[i].review
                        ul.appendChild(li1)
                        ul.appendChild(li2)
                    }   
                    })
                </script>
            </head>
            <body>
                <h1>Game Details</h1>
                <p>Title: ${game.title}</p>
                <p>Description: ${game.description}</p>
                <p>Price: $${Number(game.price).toFixed(2)}</p>
        `
        var owned = await users.findOne({ username: req.session.username }, { library: { $in: [game._id] } })
        if (owned==null) {
            page += `
                    <form action="/purchase/${game._id}" method="POST">
                        <button type="submit">Purchase</button>
                    </form>
                    <a href="/store">Back to Store</a>
                    <h1>Reviews</h1>
                    <ul id="reviewList"></ul>
                </body>
            </html>
        `
        }
        else {
            page += `
                    <form action="/review/${game._id}" method="POST">
                        <input type="radio" id="positive" name="type" group="review_type" value="positive" checked> Positive<br>
                        <input type="radio" id="negative" name="type" group="review_type" value="negative"> Negative<br>
                        <label for="review">Review:</label>
                        <textarea id="review" name="review" placeholder="Enter your review here..."></textarea><br>
                        <button type="submit">Review Game</button>
                    </form>
                    <a href="/store">Back to Store</a>
                    <h1>Reviews</h1>
                    <ul id="reviewList"></ul>
                </body>
            </html>
        `
        }
        res.send(page)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/reviews_data/:id', requireAdmin, async (req, res) => {
    var allReviews = await reviews.find({gameId: req.params.id}).toArray()
    res.json(allReviews)
})

app.post('/review/:id', requireLogin, express.urlencoded(), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        var owned = await users.findOne({ username: req.session.username }, { library: { $in: [game._id] } })
        if (owned==null) {
            return res.status(400).send('You don\'t own this game')
        }
        await reviews.insertOne({ type: req.body.type, review: req.body.review, username: req.session.username , gameId: game._id })
        res.redirect('/game/' + game._id)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.post('/purchase/:id', requireLogin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })``
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        var user = await users.findOne({ username: req.session.username })
        if (user.library.includes(game._id)) {
            return res.status(400).send('You already own this game')
        }
        await users.updateOne({ username: req.session.username }, { $push: { library: game._id } })
        res.redirect('/store')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/create_game', requireDeveloper, (req, res) => {
    res.sendFile(path.join(__dirname, 'create_game.html'))
})

app.post('/create_game_action', requireDeveloper, express.urlencoded(), async (req, res) => {
    var game = await games.findOne({title: req.body.title})
    if (game==null) {
        await games.insertOne({ title: req.body.title, genre: req.body.genre, description: req.body.description, price: parseFloat(req.body.price) })
        await users.updateOne({ username: req.session.username }, { $push: { games: req.body.title } })
        return res.redirect('/home')
    }
    return res.sendFile(path.join(__dirname, 'create_game_action_failure.html'))
})

app.get('/manage_games_developer', requireDeveloper, (req, res) => {
    res.sendFile(path.join(__dirname, 'manage_games_developer.html'))
})

app.get('/manage_games_developer_data', requireDeveloper, async (req, res) => {
    var user = await users.findOne({ username: req.session.username })
    var createdGames = await games.find({ _id: { $in: user.games } }).toArray()
    res.json(createdGames)
})

app.get('/game/developer/:id', requireDeveloper, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        var page = `
        <!DOCTYPE html>
        <html>
            <head>
                <title>Not Steam Game Management</title>
            </head>
            <body>
                <h1>Game Details</h1>
                <form action="/edit_game/${game._id}" method="POST">
                    <label for="title">Title:</label>
                    <input type="text" id="title" name="title" autocomplete="${game.title}"><br>
                    <label for="description">Description:</label>
                    <textarea id="description" name="description" autocomplete="${game.description}"></textarea><br>
                    <label for="price">Price:</label>
                    <input type="number" id="price" name="price" step="0.01" autocomplete="${Number(game.price).toFixed(2)}"><br>
                    <button type="submit" value="Submit">Update Game</button>
                </form>
                <form action="/delete_game/developer/${game._id}" method="POST">
                    <button type="submit">Delete Game</button>
                </form>
                <a href="/manage_games_developer">Back to Game Manager</a>
            </body>
        </html>
        `
        res.send(page)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.post('/edit_game/:id', requireDeveloper, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        if (req.body.title==null || req.body.description==null || req.body.price==null) {
            return res.status(400).send('Missing required fields')
        }
        var existingGame = await games.findOne({ title: req.body.title })
        if (existingGame && existingGame._id.toString()!=game._id.toString()) {
            return res.status(400).send('Game with this title already exists')
        }
        await games.updateOne({ _id: game._id }, { $set: { title: req.body.title, description: req.body.description, price: parseFloat(req.body.price) } })
        res.redirect('/manage_games_developer')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.post('/delete_game/developer/:id', requireDeveloper, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var gameId = new ObjectId(req.params.id)
        var result = await games.deleteOne({ _id: gameId })
        if (result.deletedCount==0) {
            return res.status(404).send('Game not found')
        }
        await users.updateMany({}, { $pull: { library: gameId, games: gameId } })
        await reviews.deleteMany({ gameId: gameId })
        res.redirect('/manage_games_developer')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/manage_games_admin', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'manage_games_admin.html'))
})

app.get('/game/admin/:id', requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        var page = `
        <!DOCTYPE html>
        <html>
            <head>
                <title>Not Steam Game Management</title>
            </head>
            <body>
                <h1>Game Details</h1>
                <p>Title: ${game.title}</p>
                <p>Description: ${game.description}</p>
                <p>Price: $${Number(game.price).toFixed(2)}</p>
                <form action="/delete_game/admin/${game._id}" method="POST">
                    <button type="submit">Delete Game</button>
                </form>
                <a href="/manage_games_admin">Back to Game Management</a>
            </body>
        </html>
        `
        res.send(page)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.post('/delete_game/admin/:id', requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var gameId = new ObjectId(req.params.id)
        var result = await games.deleteOne({ _id: gameId })
        if (result.deletedCount==0) {
            return res.status(404).send('Game not found')
        }
        await users.updateMany({}, { $pull: { library: gameId, games: gameId } })
        await reviews.deleteMany({ gameId: gameId })
        res.redirect('/manage_games_admin')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/manage_users', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'manage_users.html'))
})

app.get('/users_data', requireAdmin, async (req, res) => {
    var allUsers = await users.find({}).toArray()
    res.json(allUsers)
})

app.post('/delete_user/:id', requireAdmin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid user id')
        }
        var userId = new ObjectId(req.params.id)
        var user = await users.findOne({ _id: userId })
        if (user==null) {
            return res.status(404).send('User not found')
        }
        var theirGames = await games.find({ developer: user.username }).project({ _id: 1 }).toArray()
        var ids = theirGames.map(function (game) { return game._id })
        await games.deleteMany({ developer: user.username })
        await reviews.deleteMany({ userId: userId })
        await users.updateMany({}, { $pull: { library: { $in: ids }, games: { $in: ids } } })
        await users.deleteOne({ _id: userId })
        res.redirect('/manage_users')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.listen(8080,()=>{
    console.log('Server started...')
})