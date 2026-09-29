import { betterAuth } from "better-auth";
import { db } from "./database";

export const auth = betterAuth({
  appName: "Slotbook",
  baseURL: process.env.BETTER_AUTH_URL,
  database: db,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
});
