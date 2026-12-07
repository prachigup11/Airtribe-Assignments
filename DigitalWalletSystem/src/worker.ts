import { runReconciliation } from "./reconciliation";

async function run() {
  try {
    const report = await runReconciliation();
    console.log("Reconciliation:", report.status);
  } catch (error) {
    console.error(error);
  }
}

run();
setInterval(run, 24 * 60 * 60 * 1000);
