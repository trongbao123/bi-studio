import sample from "./life-meta-playbook.json";

/** Bản học tổng hợp cho kiểm thử metadata, không chứa nguồn private. */
export const fixturePlaybook = { ...sample, version: 1 as const };
