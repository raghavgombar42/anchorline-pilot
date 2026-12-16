import { accountConfig, lockAccount, account } from "../lib/alpaca";

// Turns margin off (multiplier 1) and shorting off on the Alpaca PAPER account, then reads it back.
async function main() {
  console.log("before:", await accountConfig());
  console.log("after: ", await lockAccount());
  const a = await account();
  console.log(`account ${a.account_number.slice(0, 4)}… multiplier ${a.multiplier} · shorting_enabled ${a.shorting_enabled} · buying_power ${a.buying_power} · cash ${a.cash}`);
}
main().catch((e) => { console.error("❌", (e as Error).message); process.exit(1); });
