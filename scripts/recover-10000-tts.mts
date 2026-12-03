import { eq } from "drizzle-orm";
import { db } from "../src/db";
import { videos, chapters } from "../src/db/schema";
import { loadNarrators } from "../pipeline/tts-narrators";
import { narratorFor } from "../src/lib/tts/vieneu-voices";
import { startKaggleTts, finishKaggleTts } from "../pipeline/tts-kaggle";

const [chapter] = await db().select({text: chapters.content, seriesId: chapters.seriesId})
  .from(videos).innerJoin(chapters, eq(chapters.id,videos.chapterId)).where(eq(videos.id,10000));
if (!chapter?.text) throw new Error("Missing chapter for video 10000");
const narrator = narratorFor("history",await loadNarrators(chapter.seriesId));
const request = {text:chapter.text,dir:"recovered",narrator,voice:`vieneu-${narrator}`,gpu:true};
const session = await startKaggleTts(request);
if (!session) throw new Error("No GPU session");
console.log("Kaggle narration",session.kernelUrl);
const result = await finishKaggleTts({...request,session});
console.log(result);
if (result.downloaded !== session.indices.length) throw new Error("Incomplete GPU narration");
