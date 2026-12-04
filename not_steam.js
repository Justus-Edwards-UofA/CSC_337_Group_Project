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

app.get('/style.css', (req, res) => {
    res.sendFile(path.join(__dirname, 'style.css'))
})

app.get('/user_type', requireLogin, (req, res) => {
    res.json({ usertype: req.session.usertype })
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
    res.sendFile(path.join(__dirname, 'new_user.html'))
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
        <title>Vapor - ${escapeHtml(game.title)}</title>
        <style>
            body
            {
                margin: 0;
                background-color: #1b2230;
                color: #d8dee9;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 14px;
            }
            #header
            {
                background-color: #1f4f8a;
                padding: 12px 20px;
            }
            #logo
            {
                display: inline-block;
                color: #ffcc33;
                font-size: 24px;
                font-weight: bold;
                margin-right: 30px;
            }
            #header a
            {
                color: white;
                text-decoration: none;
                margin-right: 15px;
            }
            #header form
            {
                display: inline-block;
            }
            #header button
            {
                padding: 4px 10px;
            }
            #content
            {
                width: 860px;
                margin: 20px auto;
                padding: 20px;
                background-color: #252e3e;
                border: 1px solid #34405a;
            }
            h1
            {
                font-size: 20px;
                color: #7fb3ff;
                margin-top: 0;
            }
            h2
            {
                color: white;
                margin-top: 0;
            }
            a
            {
                color: #7fb3ff;
            }
            table
            {
                border-collapse: collapse;
                width: 100%;
            }
            th, td
            {
                border: 1px solid #3a4760;
                padding: 8px;
                text-align: left;
            }
            th
            {
                background-color: #2f3b52;
                color: white;
            }
            button
            {
                background-color: #ffcc33;
                color: #1b2230;
                border: 1px solid #d9a600;
                padding: 6px 14px;
                font-family: Arial, Helvetica, sans-serif;
                font-weight: bold;
                cursor: pointer;
            }
            label
            {
                display: inline-block;
                width: 150px;
                vertical-align: top;
                padding-top: 4px;
            }
            .box
            {
                width: 250px;
                padding: 4px;
                margin-bottom: 10px;
                background-color: #1b2230;
                color: #d8dee9;
                border: 1px solid #4a5875;
                font-family: Arial, Helvetica, sans-serif;
            }
            textarea.box
            {
                height: 80px;
            }
            .note
            {
                color: #9aa5b8;
            }
            .game-info
            {
                color: #9aa5b8;
            }
            .buy-box
            {
                background-color: #2f3b52;
                padding: 15px;
                margin: 20px 0;
            }
            .buy-box form
            {
                display: inline-block;
            }
            .buy-right
            {
                float: right;
            }
            .price
            {
                background-color: #1b2230;
                color: #ffcc33;
                font-weight: bold;
                padding: 6px 10px;
                margin-right: 10px;
            }
            .owned
            {
                background-color: #1f4f8a;
                color: white;
                font-weight: bold;
                padding: 6px 10px;
            }
            .review
            {
                background-color: #2f3b52;
                padding: 10px;
                margin-bottom: 8px;
            }
            .review-tag
            {
                font-weight: bold;
                margin-right: 10px;
            }
            .positive .review-tag
            {
                color: #7fb3ff;
            }
            .negative .review-tag
            {
                color: #ffcc33;
            }
            #review
            {
                width: 500px;
            }
            .review p
            {
                margin-bottom: 0;
            }
        </style>
        <script>
            function addLink(span, href, text)
            {
                var a = document.createElement('a')
                a.href = href
                a.appendChild(document.createTextNode(text))
                span.appendChild(document.createTextNode(' '))
                span.appendChild(a)
            }

            function addRoleLinks()
            {
                fetch('/user_type')
                .then(function (res)
                {
                    return res.json()
                })
                .then(function (data)
                {
                    var span = document.getElementById('role-links')
                    if (data.usertype == 'developer')
                    {
                        addLink(span, '/create_game', 'Create Game')
                        addLink(span, '/manage_games_developer', 'Manage Games')
                    }
                    else if (data.usertype == 'admin')
                    {
                        addLink(span, '/manage_users', 'Manage Users')
                        addLink(span, '/manage_games_admin', 'Manage Games')
                    }
                })
            }

            function makeReview(review)
            {
                var div = document.createElement('div')
                div.setAttribute('class', 'review ' + review.type)

                var tag = document.createElement('span')
                tag.setAttribute('class', 'review-tag')
                if (review.type == 'positive')
                {
                    tag.appendChild(document.createTextNode('Recommended'))
                }
                else
                {
                    tag.appendChild(document.createTextNode('Not Recommended'))
                }
                div.appendChild(tag)

                var name = document.createElement('span')
                name.setAttribute('class', 'game-info')
                name.appendChild(document.createTextNode('by ' + review.username))
                div.appendChild(name)

                var p = document.createElement('p')
                p.appendChild(document.createTextNode(review.review))
                div.appendChild(p)

                return div
            }

            window.onload = function ()
            {
                addRoleLinks()
                fetch('/reviews_data/${game._id}')
                .then(function (res)
                {
                    return res.json()
                })
                .then(function (list)
                {
                    var div = document.getElementById('review-list')
                    var summary = document.getElementById('review-summary')
                    if (list.length == 0)
                    {
                        summary.appendChild(document.createTextNode('No reviews yet.'))
                        return
                    }
                    var positive = 0
                    for (var i = 0; i < list.length; i++)
                    {
                        if (list[i].type == 'positive')
                        {
                            positive++
                        }
                        div.appendChild(makeReview(list[i]))
                    }
                    summary.appendChild(document.createTextNode(positive + ' of ' + list.length + ' reviews recommend this game.'))
                })
            }
        </script>
    </head>
    <body>
        <div id="header">
            <div id="logo">VAPOR</div>
            <a href="/home">Home</a>
            <a href="/store">Store</a>
            <a href="/library">Library</a>
            <a href="/edit_profile">Edit Profile</a>
            <span id="role-links"></span>
            <form action="/logout" method="POST">
                <button type="submit">Logout</button>
            </form>
        </div>
        <div id="content">
            <h1>${escapeHtml(game.title)}</h1>
            <p class="game-info">${escapeHtml(game.genre)} | by ${escapeHtml(game.developer)}</p>
            <p>${escapeHtml(game.description)}</p>
`
        var owned = await users.findOne({ username: req.session.username, library: game._id })
        if (owned==null) {
            page += `
            <div class="buy-box">
                <div class="buy-right">
                    <span class="price">$${Number(game.price).toFixed(2)}</span>
                    <form action="/purchase/${game._id}" method="POST">
                        <button type="submit">Purchase</button>
                    </form>
                </div>
                <h2>Buy ${escapeHtml(game.title)}</h2>
            </div>
`
        }
        else {
            page += `
            <div class="buy-box">
                <div class="buy-right">
                    <span class="owned">In Library</span>
                </div>
                <h2>Write a Review</h2>
                <form action="/review/${game._id}" method="POST">
                    <input type="radio" id="positive" name="type" value="positive" checked> Recommended
                    <input type="radio" id="negative" name="type" value="negative"> Not Recommended<br><br>
                    <textarea class="box" id="review" name="review" placeholder="What did you think of this game?"></textarea><br>
                    <button type="submit">Post Review</button>
                </form>
            </div>
`
        }
        page += `
            <h1>Reviews</h1>
            <p class="note" id="review-summary"></p>
            <div id="review-list"></div>
            <br>
            <a href="/store">Back to Store</a>
        </div>
    </body>
</html>
`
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
        <title>Vapor - Edit Game</title>
        <style>
            body
            {
                margin: 0;
                background-color: #1b2230;
                color: #d8dee9;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 14px;
            }
            #header
            {
                background-color: #1f4f8a;
                padding: 12px 20px;
            }
            #logo
            {
                display: inline-block;
                color: #ffcc33;
                font-size: 24px;
                font-weight: bold;
                margin-right: 30px;
            }
            #header a
            {
                color: white;
                text-decoration: none;
                margin-right: 15px;
            }
            #header form
            {
                display: inline-block;
            }
            #header button
            {
                padding: 4px 10px;
            }
            #content
            {
                width: 860px;
                margin: 20px auto;
                padding: 20px;
                background-color: #252e3e;
                border: 1px solid #34405a;
            }
            h1
            {
                font-size: 20px;
                color: #7fb3ff;
                margin-top: 0;
            }
            h2
            {
                color: white;
                margin-top: 0;
            }
            a
            {
                color: #7fb3ff;
            }
            table
            {
                border-collapse: collapse;
                width: 100%;
            }
            th, td
            {
                border: 1px solid #3a4760;
                padding: 8px;
                text-align: left;
            }
            th
            {
                background-color: #2f3b52;
                color: white;
            }
            button
            {
                background-color: #ffcc33;
                color: #1b2230;
                border: 1px solid #d9a600;
                padding: 6px 14px;
                font-family: Arial, Helvetica, sans-serif;
                font-weight: bold;
                cursor: pointer;
            }
            label
            {
                display: inline-block;
                width: 150px;
                vertical-align: top;
                padding-top: 4px;
            }
            .box
            {
                width: 250px;
                padding: 4px;
                margin-bottom: 10px;
                background-color: #1b2230;
                color: #d8dee9;
                border: 1px solid #4a5875;
                font-family: Arial, Helvetica, sans-serif;
            }
            textarea.box
            {
                height: 80px;
            }
            .note
            {
                color: #9aa5b8;
            }
            .game-info
            {
                color: #9aa5b8;
            }
            .buy-box
            {
                background-color: #2f3b52;
                padding: 15px;
                margin: 20px 0;
            }
            .buy-box form
            {
                display: inline-block;
            }
            .buy-right
            {
                float: right;
            }
            .price
            {
                background-color: #1b2230;
                color: #ffcc33;
                font-weight: bold;
                padding: 6px 10px;
                margin-right: 10px;
            }
            .owned
            {
                background-color: #1f4f8a;
                color: white;
                font-weight: bold;
                padding: 6px 10px;
            }
            .review
            {
                background-color: #2f3b52;
                padding: 10px;
                margin-bottom: 8px;
            }
            .review-tag
            {
                font-weight: bold;
                margin-right: 10px;
            }
            .positive .review-tag
            {
                color: #7fb3ff;
            }
            .negative .review-tag
            {
                color: #ffcc33;
            }
            #review
            {
                width: 500px;
            }
            .review p
            {
                margin-bottom: 0;
            }
        </style>
    </head>
    <body>
        <div id="header">
            <div id="logo">VAPOR</div>
            <a href="/home">Home</a>
            <a href="/store">Store</a>
            <a href="/library">Library</a>
            <a href="/edit_profile">Edit Profile</a>
            <a href="/create_game">Create Game</a>
            <a href="/manage_games_developer">Manage Games</a>
            <form action="/logout" method="POST">
                <button type="submit">Logout</button>
            </form>
        </div>
        <div id="content">
            <h1>Edit ${escapeHtml(game.title)}</h1>
            <form action="/edit_game/${game._id}" method="POST">
                <label for="title">Title:</label>
                <input type="text" class="box" id="title" name="title" value="${escapeHtml(game.title)}"><br>
                <label for="genre">Genre:</label>
                <input type="text" class="box" id="genre" name="genre" value="${escapeHtml(game.genre)}"><br>
                <label for="description">Description:</label>
                <textarea class="box" id="description" name="description">${escapeHtml(game.description)}</textarea><br>
                <label for="price">Price:</label>
                <input type="number" class="box" id="price" name="price" step="0.01" min="0" value="${Number(game.price).toFixed(2)}"><br>
                <button type="submit" value="Submit">Update Game</button>
            </form>
            <div class="buy-box">
                <h2>Delete Game</h2>
                <p class="note">This removes the game from the store, from every library, and deletes its reviews.</p>
                <form action="/delete_game/developer/${game._id}" method="POST" onsubmit="return confirm('Delete this game?')">
                    <button type="submit">Delete Game</button>
                </form>
            </div>
            <a href="/manage_games_developer">Back to Game Manager</a>
        </div>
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
        <title>Vapor - Manage Game</title>
        <style>
            body
            {
                margin: 0;
                background-color: #1b2230;
                color: #d8dee9;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 14px;
            }
            #header
            {
                background-color: #1f4f8a;
                padding: 12px 20px;
            }
            #logo
            {
                display: inline-block;
                color: #ffcc33;
                font-size: 24px;
                font-weight: bold;
                margin-right: 30px;
            }
            #header a
            {
                color: white;
                text-decoration: none;
                margin-right: 15px;
            }
            #header form
            {
                display: inline-block;
            }
            #header button
            {
                padding: 4px 10px;
            }
            #content
            {
                width: 860px;
                margin: 20px auto;
                padding: 20px;
                background-color: #252e3e;
                border: 1px solid #34405a;
            }
            h1
            {
                font-size: 20px;
                color: #7fb3ff;
                margin-top: 0;
            }
            h2
            {
                color: white;
                margin-top: 0;
            }
            a
            {
                color: #7fb3ff;
            }
            table
            {
                border-collapse: collapse;
                width: 100%;
            }
            th, td
            {
                border: 1px solid #3a4760;
                padding: 8px;
                text-align: left;
            }
            th
            {
                background-color: #2f3b52;
                color: white;
            }
            button
            {
                background-color: #ffcc33;
                color: #1b2230;
                border: 1px solid #d9a600;
                padding: 6px 14px;
                font-family: Arial, Helvetica, sans-serif;
                font-weight: bold;
                cursor: pointer;
            }
            label
            {
                display: inline-block;
                width: 150px;
                vertical-align: top;
                padding-top: 4px;
            }
            .box
            {
                width: 250px;
                padding: 4px;
                margin-bottom: 10px;
                background-color: #1b2230;
                color: #d8dee9;
                border: 1px solid #4a5875;
                font-family: Arial, Helvetica, sans-serif;
            }
            textarea.box
            {
                height: 80px;
            }
            .note
            {
                color: #9aa5b8;
            }
            .game-info
            {
                color: #9aa5b8;
            }
            .buy-box
            {
                background-color: #2f3b52;
                padding: 15px;
                margin: 20px 0;
            }
            .buy-box form
            {
                display: inline-block;
            }
            .buy-right
            {
                float: right;
            }
            .price
            {
                background-color: #1b2230;
                color: #ffcc33;
                font-weight: bold;
                padding: 6px 10px;
                margin-right: 10px;
            }
            .owned
            {
                background-color: #1f4f8a;
                color: white;
                font-weight: bold;
                padding: 6px 10px;
            }
            .review
            {
                background-color: #2f3b52;
                padding: 10px;
                margin-bottom: 8px;
            }
            .review-tag
            {
                font-weight: bold;
                margin-right: 10px;
            }
            .positive .review-tag
            {
                color: #7fb3ff;
            }
            .negative .review-tag
            {
                color: #ffcc33;
            }
            #review
            {
                width: 500px;
            }
            .review p
            {
                margin-bottom: 0;
            }
        </style>
    </head>
    <body>
        <div id="header">
            <div id="logo">VAPOR</div>
            <a href="/home">Home</a>
            <a href="/store">Store</a>
            <a href="/library">Library</a>
            <a href="/edit_profile">Edit Profile</a>
            <a href="/manage_users">Manage Users</a>
            <a href="/manage_games_admin">Manage Games</a>
            <form action="/logout" method="POST">
                <button type="submit">Logout</button>
            </form>
        </div>
        <div id="content">
            <h1>${escapeHtml(game.title)}</h1>
            <p class="game-info">${escapeHtml(game.genre)} | by ${escapeHtml(game.developer)}</p>
            <p>${escapeHtml(game.description)}</p>

            <div class="buy-box">
                <div class="buy-right">
                    <span class="price">$${Number(game.price).toFixed(2)}</span>
                </div>
                <h2>Remove Game</h2>
                <p class="note">This removes the game from the store, from every library, and deletes its reviews.</p>
                <form action="/delete_game/admin/${game._id}" method="POST" onsubmit="return confirm('Delete this game?')">
                    <button type="submit">Delete Game</button>
                </form>
            </div>
            <a href="/manage_games_admin">Back to Game Management</a>
        </div>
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