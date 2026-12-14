import unittest

from qc_scoring import (PromptMissing, chunk_prompt, chunk_scores_from_defects, chunk_template, cue_offset, extract_json_object,
                        looks_like_fp16_garbage, merge_chunk_scores, normalize_words, offset_to_score, render_template,
                        score_voice_and_subtitles, substring_error_rate, wer_to_score, word_error_rate)

CHUNK_TEMPLATE = "[qc.chunk] {{count}}|{{step}}|{{t0}}|{{t1}}|{{narration}}|{{context}}"
CHUNK_INPUT = {"count": 4, "step": 3, "t0": 6, "t1": 18.4, "narration": "", "context": "x" * 600}


def words(text, start=0.0, step=0.4):
    return [{"word": w, "start": start + i * step, "end": start + i * step + 0.3} for i, w in enumerate(text.split())]


class WerToScore(unittest.TestCase):
    def test_gioi_han(self):
        self.assertEqual(wer_to_score(0.0), 100)
        self.assertEqual(wer_to_score(0.10), 100)
        self.assertEqual(wer_to_score(0.35), 50)
        self.assertEqual(wer_to_score(0.60), 0)
        self.assertEqual(wer_to_score(1.5), 0)

    def test_wer_bo_dau_cau_va_hoa_thuong(self):
        self.assertEqual(word_error_rate(normalize_words("Mẹ tôi, đã về."), normalize_words("mẹ tôi đã về")), 0.0)
        self.assertEqual(word_error_rate(normalize_words("a b c d"), normalize_words("a b")), 0.5)
        self.assertEqual(word_error_rate([], ["x"]), 0.0)


class OffsetScore(unittest.TestCase):
    def test_gioi_han(self):
        self.assertEqual(offset_to_score(0.2), 100)
        self.assertEqual(offset_to_score(-3.5), 0)
        self.assertEqual(offset_to_score(1.7), 50)


class SubstringErrorRate(unittest.TestCase):
    def test_tu_thua_hai_dau_khong_tinh(self):
        self.assertEqual(substring_error_rate(["a", "b"], ["x", "a", "b", "y"]), 0.0)

    def test_cau_bi_cat_nua_van_dat_nguong(self):
        self.assertEqual(substring_error_rate(list("abcdefgh"), list("abcd")), 0.5)

    def test_bien_rong(self):
        self.assertEqual(substring_error_rate([], ["a"]), 0.0)
        self.assertEqual(substring_error_rate(["a", "b"], []), 1.0)


class VoiceAndSubtitles(unittest.TestCase):
    cues = [{"start": 0.0, "end": 3.0, "text": "Ngày thứ hai mươi mốt bác sĩ cho xuất viện"},
            {"start": 5.0, "end": 8.0, "text": "Mẹ có chút tiền tiết kiệm trong phong bì"}]

    def test_khop_hoan_toan(self):
        asr = words("ngày thứ hai mươi mốt bác sĩ cho xuất viện") + words("mẹ có chút tiền tiết kiệm trong phong bì", start=5.0)
        result = score_voice_and_subtitles(self.cues, asr)
        self.assertEqual(result["voice"], 100)
        self.assertEqual(result["subtitleTiming"], 100)
        self.assertEqual(result["badCues"], [])

    def test_cat_mat_cau_dau_va_lech_gio(self):
        asr = words("mẹ có chút tiền tiết kiệm trong phong bì", start=7.0)
        result = score_voice_and_subtitles(self.cues, asr)
        self.assertLess(result["voice"], 60)
        self.assertEqual(result["medianOffset"], 2.0)
        self.assertEqual(len(result["badCues"]), 2)

    def test_cau_lien_nhau_khong_tinh_tu_cua_cau_ben_canh(self):
        cues = [{"start": 0.0, "end": 2.0, "text": "Con về rồi mẹ ơi"},
                {"start": 2.0, "end": 4.0, "text": "Mẹ đang nấu cơm chiều"},
                {"start": 4.0, "end": 6.0, "text": "Cả nhà ngồi ăn với nhau"}]
        asr = words("con về rồi mẹ ơi", step=0.4) + words("mẹ đang nấu cơm chiều", start=2.0) + words("cả nhà ngồi ăn với nhau", start=4.0, step=0.33)
        result = score_voice_and_subtitles(cues, asr)
        self.assertEqual(result["voice"], 100)
        self.assertEqual(result["badCues"], [])

    def test_doc_sai_mot_cau_van_bat(self):
        cues = [{"start": 0.0, "end": 2.0, "text": "Con về rồi mẹ ơi"},
                {"start": 2.0, "end": 4.0, "text": "Mẹ đang nấu cơm chiều"}]
        asr = words("con về rồi mẹ ơi") + words("trời mưa to quá đi", start=2.0)
        bad = score_voice_and_subtitles(cues, asr)["badCues"]
        self.assertEqual([item["cue"]["text"] for item in bad], ["Mẹ đang nấu cơm chiều"])

    def test_khong_co_asr_la_none(self):
        self.assertIsNone(score_voice_and_subtitles(self.cues, [])["voice"])
        self.assertIsNone(score_voice_and_subtitles([], words("a b c"))["voice"])

    def test_cue_ngan_khong_do_duoc_offset(self):
        self.assertIsNone(cue_offset({"start": 0, "end": 1, "text": "dạ vâng"}, words("dạ vâng")))


class ChunkScores(unittest.TestCase):
    def test_tru_theo_loi(self):
        scores = chunk_scores_from_defects([{"criterion": "visualMatch", "severity": "major"}, {"criterion": "visualMatch", "severity": "minor"}, {"criterion": "lạ", "severity": "major"}])
        self.assertEqual(scores["visualMatch"], 65)
        self.assertEqual(scores["technical"], 100)

    def test_gop_keo_ve_cum_te_nhat_va_bo_none(self):
        merged = merge_chunk_scores([{"visualMatch": 100, "musicSfx": None}, {"visualMatch": 50, "musicSfx": None}])
        self.assertEqual(merged["visualMatch"], 62)
        self.assertIsNone(merged["musicSfx"])


class VlmOutput(unittest.TestCase):
    def test_json_trong_rao_code(self):
        self.assertEqual(extract_json_object('ok ```json\n{"a": {"b": 1}}\n``` xong'), {"a": {"b": 1}})
        self.assertIsNone(extract_json_object("không có"))
        self.assertIsNone(extract_json_object('{"a": '))

    def test_fp16_rac(self):
        self.assertTrue(looks_like_fp16_garbage("!!!!!!!!"))
        self.assertTrue(looks_like_fp16_garbage("  "))
        self.assertFalse(looks_like_fp16_garbage('{"defects": []}'))


if __name__ == "__main__":
    unittest.main()


class RenderTemplate(unittest.TestCase):
    def test_thay_bien_mot_luot_va_giu_ngoac_le(self):
        self.assertEqual(render_template("a {{x}} {{ b {{y}}", {"x": "{{y}}", "y": "2"}), "a {{y}} {{ b 2")

    def test_thieu_bien_hoac_bien_thua_la_loi(self):
        with self.assertRaises(ValueError):
            render_template("a {{x}} {{y}}", {"x": "1"})
        with self.assertRaises(ValueError):
            render_template("a {{x}}", {"x": "1", "z": "3"})

    def test_ten_bien_chi_ascii_nhu_ts(self):
        self.assertEqual(render_template("{{é}}", {}), "{{é}}")


class ChunkPrompt(unittest.TestCase):
    """AC-5: câu prompt nằm trong template nạp từ jobs.json, không còn trong qc_scoring.py."""

    def test_dung_template_va_dinh_dang_bien(self):
        text = chunk_prompt(CHUNK_INPUT, CHUNK_TEMPLATE)
        self.assertEqual(text, "[qc.chunk] 4|3|6|18|(không có lời kể)|" + "x" * 500)

    def test_thieu_template_la_loi_ro(self):
        with self.assertRaises(PromptMissing):
            chunk_template({"prompts": {}})
        with self.assertRaises(PromptMissing):
            chunk_template({})
        self.assertEqual(chunk_template({"prompts": {"qc.chunk": CHUNK_TEMPLATE}}), CHUNK_TEMPLATE)
