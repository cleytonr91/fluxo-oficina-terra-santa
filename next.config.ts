import type { NextConfig } from "next";

const contingency = process.env.FLOW_CONTINGENCY_ENABLED === "true";
const nextConfig: NextConfig = {
  async redirects() {
    return contingency ? [] : ["/OS_Contingencia_Aracaju.html", "/Checklist_Recebimento.html"].map(source => ({
      source, destination: "/fluxo", permanent: false,
    }));
  },
  env: {
    NEXT_PUBLIC_FLOW_CONTINGENCY: String(contingency),
    NEXT_PUBLIC_CHECKLIST_DRIVE_ENABLED: String(contingency && [
      process.env.CHECKLIST_GOOGLE_CLIENT_ID, process.env.CHECKLIST_GOOGLE_CLIENT_SECRET,
      process.env.CHECKLIST_GOOGLE_REFRESH_TOKEN, process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    ].every(Boolean)),
  },
};

export default nextConfig;
