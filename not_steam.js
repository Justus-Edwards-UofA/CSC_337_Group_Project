var express = require('express')
var session = require('express-session')
var path = require('path')
var { MongoClient, ObjectId } = require('mongodb')
const crypto = require('crypto')
var app = express()
app.use(session({ secret: 'change-this', resave: false, saveUninitialized: false }))

var users, games, reviews

async function start() {
    try {
        var client = new MongoClient('mongodb://localhost:27017')
        await client.connect()
        var db = client.db('not_steamDB')
        users = db.collection('users')
        games = db.collection('games')
        reviews = db.collection('reviews')
        await users.createIndex({ username: 1 }, { unique: true })
        await games.createIndex({ title: 1 }, { unique: true })
        await reviews.createIndex({ gameId: 1 })
        var sampleAccounts = [
            { username: 'admin', password: 'admin', usertype: 'admin' },
            { username: 'not ubisoft',  password: 'dev',   usertype: 'developer' },
            { username: 'alice', password: 'alice123', usertype: 'user' }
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
        console.log('Startup complete. Admin login: admin / admin, Developer login: not ubisoft / dev, User login: alice / alice123...')
        app.listen(8080, () => console.log('Server started...'))
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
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

function escapeHtml(text) {
    if (text == null) {
        text = ''
    }
    text = String(text)
    text = text.replace(/&/g, '&amp;')
    text = text.replace(/</g, '&lt;')
    text = text.replace(/>/g, '&gt;')
    text = text.replace(/"/g, '&quot;')
    text = text.replace(/'/g, '&#39;')
    return text
}

app.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')))

app.get('/', (req, res) => {
    if (req.session.username) {
        return res.redirect('/home')
    }
    res.redirect('/login')
})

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
    try {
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
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.post('/new_user_action', express.urlencoded(), async (req, res) => {
    try {
        if (req.body.username==null || req.body.password==null || req.body.confirm_password==null || req.body.username=='' || req.body.password=='' || req.body.confirm_password=='') {
            return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
        }
        var user = await users.findOne({username: req.body.username})
        if (user==null) {
            if (!checkPassword(req.body.password)) {
                return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
            }
            if (req.body.password!=req.body.confirm_password) {
                return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
            }
            if (req.body.type!='user' && req.body.type!='developer') {
                return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
            }
            var hashedPass = crypto.createHash('sha256').update(req.body.password).digest('hex')
            await users.insertOne({ username: req.body.username, password: hashedPass, usertype: req.body.type, library: []})
            req.session.username = req.body.username
            req.session.usertype = req.body.type
            return res.redirect('/home')
        }
        return res.sendFile(path.join(__dirname, 'new_user_action_failure.html'))
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/edit_profile', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'edit_profile.html'))
})

app.post('/edit_profile_action', requireLogin, express.urlencoded(), async (req, res) => {
    try {
        if (req.body.username!=null && req.body.username!='') {
            var user = await users.findOne({username: req.session.username})
            var target = await users.findOne({username: req.body.username})
            if (target!=null) {
                return res.sendFile(path.join(__dirname, 'edit_profile_action_failure.html'))
            }
            await users.updateOne({ username: req.session.username }, { $set: { username: req.body.username } })
            await games.updateMany({ developer: req.session.username }, { $set: { developer: req.body.username } })
            await reviews.updateMany({ username: req.session.username }, { $set: { username: req.body.username } })
            req.session.username = req.body.username
        }
        if (req.body.password!=null && req.body.password!='' && req.body.confirm_password!=null && req.body.confirm_password!='') {
            if (!checkPassword(req.body.password)) {
                return res.sendFile(path.join(__dirname, 'edit_profile_action_failure.html'))
            }
            if (req.body.password!=req.body.confirm_password) {
                return res.sendFile(path.join(__dirname, 'edit_profile_action_failure.html'))
            }
            var hashedPass = crypto.createHash('sha256').update(req.body.password).digest('hex')
            await users.updateOne({ username: req.session.username }, { $set: { password: hashedPass } })
        }
        res.redirect('/home')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/library', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'library.html'))
})

app.get('/library_data', requireLogin, async (req, res) => {
    try {
        var user = await users.findOne({ username: req.session.username })
        var ownedGames = await games.find({ _id: { $in: user.library } }).toArray()
        res.json(ownedGames)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/store', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'store.html'))
})

app.get('/store_data', requireLogin, async (req, res) => {
    try {
        var allGames = await games.find({}).toArray()
        res.json(allGames)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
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
        var owned = await users.findOne({ username: req.session.username, library: game._id })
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

app.get('/reviews_data/:id', requireLogin, async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json([])
        }
        var allReviews = await reviews.find({gameId: new ObjectId(req.params.id)}).toArray()
        res.json(allReviews)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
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
        var owned = await users.findOne({ username: req.session.username, library: game._id })
        if (owned==null) {
            return res.status(400).send('You don\'t own this game')
        }
        if (req.body.review==null || req.body.review=='' || req.body.type==null || req.body.type=='') {
            return res.status(400).send('Missing required fields')
        }
        if (req.body.type!='positive' && req.body.type!='negative') {
            return res.status(400).send('Invalid review type')
        }
        await reviews.insertOne({ type: req.body.type, review: req.body.review, username: req.session.username , gameId: game._id })
        res.redirect('/game/' + game._id)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.post('/purchase/:id', requireLogin, express.urlencoded(), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        var user = await users.findOne({ username: req.session.username })
        if (user.library.includes(game._id)) {
            return res.status(400).send('You already own this game')
        }
        await users.updateOne({ username: req.session.username, library: { $ne: game._id } }, { $push: { library: game._id } })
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
    try {
    var game = await games.findOne({title: req.body.title})
    if (game==null) {
        if (req.body.title==null || req.body.genre==null || req.body.description==null || req.body.price==null || req.body.title=='' || req.body.genre=='' || req.body.description=='' || req.body.price=='') {
            return res.status(400).send('Missing required fields')
        }
        await games.insertOne({ title: req.body.title, genre: req.body.genre, description: req.body.description, price: parseFloat(req.body.price), developer: req.session.username })
        await users.updateOne({ username: req.session.username }, { $push: { games: req.body.title } })
        return res.redirect('/home')
    }
    return res.sendFile(path.join(__dirname, 'create_game_action_failure.html'))
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.get('/manage_games_developer', requireDeveloper, (req, res) => {
    res.sendFile(path.join(__dirname, 'manage_games_developer.html'))
})

app.get('/manage_games_developer_data', requireDeveloper, async (req, res) => {
    try {
        var createdGames = await games.find({ developer: req.session.username }).toArray()
        res.json(createdGames)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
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
                    <input type="text" id="title" name="title" value="${escapeHtml(game.title)}"><br>
                    <label for="genre">Genre:</label>
                    <input type="text" id="genre" name="genre" value="${escapeHtml(game.genre)}"><br>
                    <label for="description">Description:</label>
                    <textarea id="description" name="description">${escapeHtml(game.description)}</textarea><br>
                    <label for="price">Price:</label>
                    <input type="number" id="price" name="price" step="0.01" value="${Number(game.price).toFixed(2)}"><br>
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

app.post('/edit_game/:id', requireDeveloper, express.urlencoded(), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        if (game.developer!=req.session.username) {
            return res.status(403).send('Access denied')
        }
        if (req.body.title==null || req.body.genre==null || req.body.description==null || req.body.price==null || req.body.title=='' || req.body.genre=='' || req.body.description=='' || req.body.price=='') {
            return res.status(400).send('Missing required fields')
        }
        var existingGame = await games.findOne({ title: req.body.title })
        if (existingGame && existingGame._id.toString()!=game._id.toString()) {
            return res.status(400).send('Game with this title already exists')
        }
        await games.updateOne({ _id: game._id }, { $set: { title: req.body.title, genre: req.body.genre, description: req.body.description, price: parseFloat(req.body.price) } })
        res.redirect('/manage_games_developer')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})


app.post('/delete_game/developer/:id', requireDeveloper, express.urlencoded(), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        if (game.developer!=req.session.username) {
            return res.status(403).send('Access denied')
        }
        var result = await games.deleteOne({ _id: game._id })
        if (result.deletedCount==0) {
            return res.status(404).send('Game not found')
        }
        await users.updateMany({}, { $pull: { library: game._id, games: game._id } })
        await reviews.deleteMany({ gameId: game._id })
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

app.post('/delete_game/admin/:id', requireAdmin, express.urlencoded(), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).send('Invalid game id')
        }
        var game = await games.findOne({ _id: new ObjectId(req.params.id) })
        if (game==null) {
            return res.status(404).send('Game not found')
        }
        var result = await games.deleteOne({ _id: game._id })
        if (result.deletedCount==0) {
            return res.status(404).send('Game not found')
        }
        await users.updateMany({}, { $pull: { library: game._id, games: game._id } })
        await reviews.deleteMany({ gameId: game._id })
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
    try {
        var allUsers = await users.find({}).project({ password: 0 }).toArray()
        res.json(allUsers)
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})

app.post('/delete_user/:id', requireAdmin, express.urlencoded(), async (req, res) => {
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
        await reviews.deleteMany({ username: user.username })
        await reviews.deleteMany({ gameId: { $in: ids } })
        await users.updateMany({}, { $pull: { library: { $in: ids }, games: { $in: ids } } })
        await users.deleteOne({ _id: userId })
        res.redirect('/manage_users')
    } catch (err) {
        console.error(err)
        res.status(500).send('Server error')
    }
})