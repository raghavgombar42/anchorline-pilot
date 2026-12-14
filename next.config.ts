import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "imapflow", "mailparser", "nodemailer"],
};
export default config;
