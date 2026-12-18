import path from "node:path";
import { describe, expect, it } from "vitest";
import { bridgeLaunchOptions, profileDirOf } from "./browser";
import { wakeCorsHeaders } from "./server";
import { WebAiSite } from "./enums/WebAiSite.enum";

describe("web bridge browser", () => {
  it("AC-B1 each site keeps its own persistent profile under LOCALAPPDATA (not incognito)", () => {
    const env = { LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local" };

    const gemini = profileDirOf(WebAiSite.Gemini, env);
    const chatgpt = profileDirOf(WebAiSite.ChatGpt, env);

    expect(gemini).toBe(path.join(env.LOCALAPPDATA, "ma-ton-web-bridge", "gemini"));
    expect(chatgpt).not.toBe(gemini);
  });

  it("AC-B2 background mode opens a real window parked off-screen, never headless", () => {
    const options = bridgeLaunchOptions({ executablePath: "chrome.exe", visible: false });

    expect(options.headless).toBe(false);
    expect(options.args).toContain("--window-position=-32000,-32000");
  });

  it("AC-B3 login mode shows the window on screen", () => {
    const options = bridgeLaunchOptions({ executablePath: "chrome.exe", visible: true });

    expect(options.headless).toBe(false);
    expect(options.args?.some(arg => arg.startsWith("--window-position=-32000"))).toBe(false);
  });
});

describe("web bridge wake server", () => {
  const allowed = ["https://bistudio.vercel.app"];

  it("AC-B4 Studio origin may wake the bridge across the private-network boundary", () => {
    const headers = wakeCorsHeaders("https://bistudio.vercel.app", allowed);

    expect(headers["Access-Control-Allow-Origin"]).toBe("https://bistudio.vercel.app");
    expect(headers["Access-Control-Allow-Private-Network"]).toBe("true");
  });

  it("AC-B4 other sites get no CORS grant", () => {
    const headers = wakeCorsHeaders("https://evil.example", allowed);

    expect(headers["Access-Control-Allow-Origin"]).toBeUndefined();
  });
});
