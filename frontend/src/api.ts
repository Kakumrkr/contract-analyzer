import axios from "axios";
export const api = axios.create({
  baseURL: import.meta.env.VITE_BACKEND_URL || "http://localhost:8000",
  withCredentials: true,
});
export function message(e: unknown) {
  return axios.isAxiosError(e)
    ? e.response?.data.detail ||
        "Cannot reach the workspace. Check the API connection."
    : "Something went wrong. Please retry.";
}
export const labels = {
  contract_type: "Agreement",
  parties: "Parties",
  governing_law: "Governing law",
  start_date: "Start date",
  end_date: "End date",
  contract_value: "Total value",
  payment_terms: "Payment",
  renewal: "Renewal",
  termination: "Termination",
};
export type Source = {
  page: number | null;
  end_page: number | null;
  text: string;
  start: number;
  end: number;
};
export type Turn = {
  role: string;
  content: string;
  sources?: Source[];
  unverified?: boolean;
  partial?: boolean;
};
export type Review = {
  summary: string;
  summary_sources: Source[];
  schema: Record<string, string | null>;
  evidence: Record<string, Source>;
  risks: {
    title: string;
    description: string;
    score: number;
    source: Source | null;
  }[];
  truncated: boolean;
  tokens: number;
  sections: number;
};
export type Entry = {
  id: string;
  filename: string;
  status: string;
  expires: number;
  sample: boolean;
};
export type DocumentData = Entry & {
  text: string;
  history: Turn[];
  analysis: Review | null;
  started: number;
};
export type Config = { ai: boolean; ttl: number; max_mb: number };
export const getDoc = async (id: string) =>
  (await api.get<DocumentData>("/documents/" + id)).data;
export const list = async () => (await api.get<Entry[]>("/documents/")).data;
export const severity = ["", "Minor", "Low", "Medium", "High", "Critical"];
export const path = (id: string) => "#/" + id;
