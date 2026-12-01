var express = require('express')
var app = express()
var fs = require('fs')
var path = require('path')


var userList = loadUsers()

function storeUser(){
    var username = document.getElementById('username').value
    window.localStorage.setItem('username', username)
}

function updateUrls(){
    var username = window.localStorage.getItem('username')
    if(username!=null){
        var aList = document.getElementsByTagName('a')
        for(var i=0;i<aList.length;i++){
            aList[i].href += '?username=' + username
        }
    }
}

function sendReq(url){
    var username = window.localStorage.getItem('username')
    var body = {}
    if(username!=null){
        body = {'username': username}
    }
    fetch(url, {
        'method': 'POST',
        'body': JSON.stringify(body),
        'headers': {'Content-Type': 'application/json'}
    })
    .then(function (res){
        return res.text()
    })
    .then(function (text){
        document.open()
        document.write(text)
        document.close()
    })
    .catch(function(err){
        console.log(err)
    })
}

function getUser(){
    var spn = document.getElementById("name")
    spn.innerText = window.localStorage.getItem('username')
}

function loadUsers(){
    try{
        var content = fs.readFileSync('users.txt', {'encoding':'utf8'})
        var lines = content.split('\n')
        var result = []
        for(var i=0;i<lines.length-1;i++){
            var line = lines[i].split(',')
            result.push({'username':line[0], 'password':line[1], 'usertype':line[2]})
        }
        return result
    }catch(err){
        console.log(err)
        return []
    }
}

function checkLogin(username, password){
    for(var i=0;i<userList.length;i++){
        var user = userList[i]
        if((user.username==username) && (user.password==password)){
            return true
        }
    }
    return false
}

function checkAdmin(username){
    for(var i=0;i<userList.length;i++){
        var user = userList[i]
        if((user.username==username) && (user.usertype=='admin')){
            return true
        }
    }
    return false
}

app.get('/',(req,res)=>{
    res.sendFile(path.join(__dirname, 'login.html'))
})

app.post('/home',(req,res)=>{
    //add logic to check if username and password are correct
    res.sendFile(path.join(__dirname, 'home.html'))
})

app.get('/newUser',(req,res)=>{
    res.sendFile(path.join(__dirname, 'newUser.html'))
})

app.listen(8080,()=>{
    console.log('Server started...')
})