const express=require("express");
const router= express.Router();
const {handleGithubWebhook}= require("./github.controller.js");

// define github webhook route 
router.post(
    '/github',
    express.raw({type:"application/json"}),
    handleGithubWebhook
);

// export router
module.exports= router;