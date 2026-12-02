function handleGithubWebhook(req,res){
    try{
        const event = req.headers["x-github-event"];

        const payload = JSON.parse(req.body.toString());
        console.log("Github Event", event);

             if (event === "push") {

            console.log("Repository:", payload.repository.full_name);

            console.log("Branch:", payload.ref);

            console.log("Commits:", payload.commits.length);

        }

        // send response to githhub
        return res.status(200).json({
            message: "Webhook received successfully"
        });

    }
    catch(error){
        console.log("Error:", error.message);

        return res.status(500).json({
            message: "Something went wrong"
        });
    }
    
   
}
 // Export controller
  module.exports = { handleGithubWebhook };