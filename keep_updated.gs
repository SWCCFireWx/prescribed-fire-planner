/**
 * Prescribed Fire Burn Planner: keep the site updating on time.
 *
 * GitHub's own scheduler sometimes runs hours late or skips runs when GitHub is busy. This script uses a
 * Google Apps Script timer (which runs reliably) to start the planner's "Update data" workflow every hour.
 * The workflow itself skips the work unless the site's data is 2+ hours old, so the site still updates
 * about every 3 hours, and a missed update is retried every hour until it succeeds. It can also email you if
 * the site goes more than 9 hours without updating (the same point at which the page shows OUT OF DATE).
 *
 * ONE-TIME SETUP (about 10 minutes)
 *   A. Make a GitHub token that can ONLY start this repository's workflows:
 *      1. On github.com (signed in as SWCCFireWx): your picture (top right) → Settings → Developer settings
 *         → Personal access tokens → Fine-grained tokens → Generate new token.
 *      2. Token name: "Burn Planner updater". Expiration: the longest allowed (note the date in your calendar).
 *      3. Repository access: "Only select repositories" → prescribed-fire-planner.
 *      4. Permissions → Repository permissions → Actions: "Read and write". Leave everything else as is.
 *      5. Generate token, and copy it (it starts with github_pat_). GitHub shows it only once.
 *   B. Put this script in Google Apps Script:
 *      1. Go to https://script.google.com → New project. Name it "Burn Planner updater".
 *      2. Delete the sample code, paste in this whole file, and click Save.
 *      3. Click the gear (Project Settings) on the left → Script Properties → Add script property:
 *           Property: GITHUB_TOKEN      Value: (paste the token)
 *         Click Save script properties. (The token is stored privately, never in the code.)
 *      4. Back in the Editor (< > icon), choose "setupKeepUpdated" next to Debug and click Run.
 *         Approve the permissions (Review permissions → your account → Advanced → Go to project → Allow).
 *      5. The Execution log should say "Started the update workflow (GitHub answered 204)".
 *   Done: it now runs every hour on its own. Run setupKeepUpdated again any time; it won't make duplicates.
 *
 * WHEN THE TOKEN EXPIRES: you'll get an email. Make a new token (step A), replace GITHUB_TOKEN in
 * Script Properties, and that's it.
 */

const CONFIG = {
  owner: "SWCCFireWx",
  repo: "prescribed-fire-planner",
  workflow: "update-data.yml",
  branch: "main",
  siteData: "https://swccfirewx.github.io/prescribed-fire-planner/data/manifest.json",
  // Email if the site goes this many hours without updating (0 = never email). At most one email every 6 hours.
  alertAfterHours: 9,
  alertEmail: "krista.king@usda.gov, carkrista95@gmail.com",
};

// Run once: sets up the hourly timer and starts one update check right away.
function setupKeepUpdated() {
  if (!PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN")) {
    throw new Error("Add the GITHUB_TOKEN script property first (Project Settings → Script Properties). See the steps at the top.");
  }
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === "pokeWorkflow")
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("pokeWorkflow").timeBased().everyHours(1).create();
  Logger.log("Hourly timer is set up.");
  pokeWorkflow();
}

// Runs every hour: asks GitHub to start the update (it skips itself unless the data is 2+ hours old).
function pokeWorkflow() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("GITHUB_TOKEN");
  const url = `https://api.github.com/repos/${CONFIG.owner}/${CONFIG.repo}/actions/workflows/${CONFIG.workflow}/dispatches`;
  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    payload: JSON.stringify({ ref: CONFIG.branch, inputs: { force: "false" } }),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code === 204) {
    Logger.log("Started the update workflow (GitHub answered 204). It skips itself if the site is already fresh.");
  } else {
    const msg = `GitHub answered ${code}: ${res.getContentText().slice(0, 300)}`;
    Logger.log("Couldn't start the update workflow. " + msg);
    if (code === 401 || code === 403 || code === 404) {
      alertOnce("token", "Burn Planner updater: GitHub token needs attention",
        "The hourly updater couldn't start the site's update workflow.\n\n" + msg +
        "\n\nMost likely the GitHub token expired or lost access. Make a new fine-grained token " +
        "(Actions: Read and write, only the prescribed-fire-planner repository) and replace GITHUB_TOKEN in the " +
        "Apps Script project's Script Properties.");
    }
  }
  checkSiteAge();
}

// Emails you if the live site hasn't updated in CONFIG.alertAfterHours hours.
function checkSiteAge() {
  if (!CONFIG.alertAfterHours) return;
  try {
    const res = UrlFetchApp.fetch(CONFIG.siteData + "?t=" + Date.now(), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return;
    const gen = JSON.parse(res.getContentText()).generated || 0;
    const ageH = (Date.now() / 1000 - gen) / 3600;
    Logger.log(`Live site data is ${ageH.toFixed(1)} hours old.`);
    if (ageH >= CONFIG.alertAfterHours) {
      alertOnce("stale", `Burn Planner site is ${Math.round(ageH)} hours out of date`,
        `The Prescribed Fire Burn Planner hasn't updated in ${ageH.toFixed(1)} hours.\n\n` +
        `Check the Actions tab: https://github.com/${CONFIG.owner}/${CONFIG.repo}/actions\n` +
        "Look for a red X on the latest \"Update data\" run, or start one with Run workflow.");
    }
  } catch (e) {
    Logger.log("Couldn't check the site's age: " + e);
  }
}

function alertOnce(key, subject, body) {
  if (!CONFIG.alertEmail) return;
  const props = PropertiesService.getScriptProperties(), k = "LAST_ALERT_" + key, last = +(props.getProperty(k) || 0);
  if (Date.now() - last < 6 * 3600 * 1000) return;     // at most one email of each kind every 6 hours
  MailApp.sendEmail(CONFIG.alertEmail, subject, body);
  props.setProperty(k, String(Date.now()));
  Logger.log("Sent alert email: " + subject);
}
