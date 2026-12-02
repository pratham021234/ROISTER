import type { Metadata } from "next";
import { CampaignsWorkspace } from "@/features/campaigns/components/campaigns-workspace";

export const metadata: Metadata = {
  title: "Campaigns",
  description: "Manage outbound lead qualification campaigns and ICP pipelines.",
};

export default function CampaignsPage() {
  return <CampaignsWorkspace />;
}
