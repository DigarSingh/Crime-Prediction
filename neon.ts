import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  preview: {
    realtime: {
      allowedOrigins: [
        "https://crime-prediction-india.vercel.app",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
      ],
    },
  },
  auth: true,
  aiGateway: true,
  functions: {
    hello: { name: "Hello World", source: "./hello.ts" },
    safetyapi: {
      name: "CrimeSafe Safety API",
      source: "./functions/safetyapi.ts",
      env: {
        NEON_REALTIME_SECRET: {
          value: process.env.NEON_REALTIME_SECRET,
          required: true,
        },
      },
    },
  },
  triggers: {
    "weekly-safety-digest": {
      type: "schedule",
      function: "safetyapi",
      cron: "0 3 * * 1",
      functionPath: "/cron/weekly-digest",
    },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      return { ttl: "7d" };
    }
    return {};
  },
});
