# CSC_337_Group_Project
Not Steam
CSC 337 Group Project
## Requirements
- Node.js (https://nodejs.org)
- MongoDB Community Server, running on localhost:27017

## 1. Install MongoDB (skip if already installed)

Windows (PowerShell):
winget install MongoDB.Server

Mac:
brew tap mongodb/brew
brew install mongodb-community

## 2. Start MongoDB

Windows (PowerShell as administrator):
Start-Service MongoDB
Get-Service MongoDB
The status should say `Running`.

Mac:
brew services start mongodb-community

## 3. Install the Node packages

In the project folder:
npm install express express-session mongodb

## 4. Start the server
node server.js
Wait for "Startup complete" and "Server started...", then open
http://localhost:8080
 
No database setup is needed. The server creates the database
(not_steamDB), its collections, and sample accounts and games on its
first start. It starts with 1 admin, 1 dev, and 1 user. The defualt usernames and passwords are, admin:admin, not ubisoft:dev, and alice:alice123.