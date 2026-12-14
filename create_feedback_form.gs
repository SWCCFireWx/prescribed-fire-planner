/**
 * Prescribed Fire Burn Planner: creates the feedback Google Form automatically.
 *
 * What it makes, in your Google Drive:
 *   - a Google Form, "Prescribed Fire Burn Planner – Feedback" (no sign-in needed to answer)
 *   - a Google Sheet that collects every response
 *   - (optional) an email to you each time someone sends feedback
 * It then prints the link to put in the planner's index.html, so the page's Feedback button
 * opens the form with the person's message already filled in.
 *
 * HOW TO USE (about 3 minutes)
 *   1. Go to https://script.google.com and click "New project".
 *   2. Delete the sample code, paste in this whole file, and click Save (the disk icon).
 *   3. In the toolbar, make sure "createFeedbackForm" is selected next to "Debug", then click Run.
 *   4. Google asks for permission the first time: click "Review permissions", pick your account,
 *      then "Advanced" → "Go to Untitled project (unsafe)" → "Allow". (This only means Google hasn't
 *      reviewed this script; it's your own script and only creates a form, a sheet and an email trigger.)
 *   5. When it finishes, the "Execution log" at the bottom shows the links. Copy the one labelled
 *      "PAGE LINK" and paste it into index.html as FEEDBACK_FORM (or send it to whoever maintains the page).
 *
 * Run it only once. Running it again makes a second, separate form.
 *
 * ALREADY CREATED YOUR FORM? To change where alert emails go, paste this whole file over the old code in
 * the same Apps Script project and click Save. Do NOT click Run: the alerts pick up the saved code on their own.
 */

const SETTINGS = {
  title: "Prescribed Fire Burn Planner – Feedback",
  notifyByEmail: true,          // true = email you each time someone submits feedback
  // Where the alert emails go. Blank = the Google account that runs this script.
  // Several addresses: separate with commas, e.g. "first.last@usda.gov, me@gmail.com"
  notifyTo: "krista.king@usda.gov, carkrista95@gmail.com",
};

// These must match the Feedback button's choices on the page.
const TYPE_CHOICES = ["Something's wrong", "Idea or request", "Question"];

function createFeedbackForm() {
  // ---- the form
  const form = FormApp.create(SETTINGS.title);
  form.setDescription(
    "Report a problem, suggest an idea, or ask a question about the National Prescribed Fire Burn Planner " +
    "(experimental). No sign-in needed. If you came from the Feedback button on the page, your message is " +
    "already filled in: just click Submit.");
  form.setCollectEmail(false);
  try { form.setRequireLogin(false); } catch (e) { /* only applies to Google Workspace accounts */ }
  form.setAllowResponseEdits(false);
  form.setLimitOneResponsePerUser(false);
  form.setShowLinkToRespondAgain(true);
  form.setConfirmationMessage("Thanks! Your feedback was received.");

  const typeItem = form.addMultipleChoiceItem()
    .setTitle("Type of feedback")
    .setChoiceValues(TYPE_CHOICES)
    .setRequired(true);
  const msgItem = form.addParagraphTextItem()
    .setTitle("Feedback")
    .setHelpText("What happened, or what would make the planner more useful? A link to what you were looking at is included when you use the page's Feedback button.")
    .setRequired(true);
  const whoItem = form.addTextItem()
    .setTitle("Name and office (optional)");

  // ---- the response spreadsheet
  const sheet = SpreadsheetApp.create(SETTINGS.title + " (responses)");
  form.setDestination(FormApp.DestinationType.SPREADSHEET, sheet.getId());
  PropertiesService.getScriptProperties().setProperty("SHEET_URL", sheet.getUrl());

  // ---- the "page link": a pre-filled form link with placeholders the page fills in
  const prefilled = form.createResponse()
    .withItemResponse(typeItem.createResponse(TYPE_CHOICES[0]))
    .withItemResponse(msgItem.createResponse("__MSG__"))
    .withItemResponse(whoItem.createResponse("__NAME__"))
    .toPrefilledUrl();
  const pageLink = prefilled.replace(/(entry\.\d+=)([^&]*)/g, (all, key, val) => {
    let v = val;
    try { v = decodeURIComponent(val.replace(/\+/g, " ")); } catch (e) {}
    return v === TYPE_CHOICES[0] ? key + "__TYPE__" : all;
  });

  // ---- optional email notification
  if (SETTINGS.notifyByEmail) {
    ScriptApp.newTrigger("onFeedbackSubmit").forForm(form).onFormSubmit().create();
  }

  Logger.log("Done! Your feedback form is ready.");
  Logger.log("PAGE LINK (paste into index.html as FEEDBACK_FORM):\n" + pageLink);
  Logger.log("Share link (plain form, for emails or bookmarks): " + form.getPublishedUrl());
  Logger.log("Edit the form: " + form.getEditUrl());
  Logger.log("Responses spreadsheet: " + sheet.getUrl());
  if (SETTINGS.notifyByEmail) Logger.log("You'll get an email at " + (SETTINGS.notifyTo || Session.getEffectiveUser().getEmail()) + " for each response.");
}

// Sends an email for each new response (set up by createFeedbackForm when notifyByEmail is true).
// To change where alerts go later, edit notifyTo above and click Save. No need to run anything again.
function onFeedbackSubmit(e) {
  const lines = e.response.getItemResponses().map(r => r.getItem().getTitle() + ":\n" + r.getResponse());
  const type = (e.response.getItemResponses()[0] || { getResponse: () => "Feedback" }).getResponse();
  const sheetUrl = PropertiesService.getScriptProperties().getProperty("SHEET_URL") || "";
  MailApp.sendEmail(
    SETTINGS.notifyTo || Session.getEffectiveUser().getEmail(),
    "Burn Planner feedback: " + type,
    lines.join("\n\n") + (sheetUrl ? "\n\nAll responses: " + sheetUrl : ""));
}

// TROUBLESHOOTING: sends one test alert to each address in notifyTo, separately, and logs the result.
// Safe to run any time (select "sendTestAlert" next to Debug, then Run). It does NOT create a new form.
function sendTestAlert() {
  const list = (SETTINGS.notifyTo || Session.getEffectiveUser().getEmail()).split(",").map(x => x.trim()).filter(Boolean);
  Logger.log("Emails left today for this account: " + MailApp.getRemainingDailyQuota());
  list.forEach(addr => {
    try {
      MailApp.sendEmail(addr, "Burn Planner feedback: TEST alert",
        "This is a test of the Prescribed Fire Burn Planner feedback alerts.\n\n" +
        "If you can read this at " + addr + ", alerts will reach this address.\nSent " + new Date());
      Logger.log("Sent test to " + addr);
    } catch (err) {
      Logger.log("FAILED to send to " + addr + ": " + err);
    }
  });
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "onFeedbackSubmit");
  Logger.log(triggers.length ? "Form alert trigger is set up (" + triggers.length + ")." :
    "No form alert trigger found. Run the function 'addAlertTrigger' once to add it.");
}

// Only needed if sendTestAlert says no trigger was found: reconnects alerts to your existing form.
function addAlertTrigger() {
  const url = PropertiesService.getScriptProperties().getProperty("SHEET_URL");
  const sheet = url ? SpreadsheetApp.openByUrl(url) : null;
  const formUrl = sheet ? sheet.getFormUrl() : null;
  if (!formUrl) { Logger.log("Couldn't find your form. Open the form, copy its edit link, and send it to the page maintainer."); return; }
  const form = FormApp.openByUrl(formUrl);
  ScriptApp.newTrigger("onFeedbackSubmit").forForm(form).onFormSubmit().create();
  Logger.log("Alert trigger added for: " + form.getTitle());
}
