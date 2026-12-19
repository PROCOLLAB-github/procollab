/** @format */

export const EVALUATION_SECTIONS = [
  { key: "criteria", path: "settings", query: { tab: "criteria" }, label: "Критерии" },
  { key: "experts", path: "experts", query: null, label: "Эксперты" },
  { key: "allocation", path: "projects", query: { tab: "allocation" }, label: "Распределение" },
  { key: "results", path: "results", query: null, label: "Результаты" },
] as const;
