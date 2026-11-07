import type { Metadata } from "next";
import { MetabolismSimulator } from "@/components/metabolism/MetabolismSimulator";

export const metadata: Metadata = {
  title: "Metabolism Simulator",
  description:
    "Interactive educational model of how diet, exercise, sleep and stress move glucose, insulin, ketones, glycogen and long-term metabolic health.",
};

export default function MetabolismPage() {
  return <MetabolismSimulator />;
}
