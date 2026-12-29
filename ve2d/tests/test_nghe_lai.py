"""Chạy: python -m unittest discover -s ve2d/tests -t ve2d (không cần model)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from nghe_lai import Take, best_take,listening_problem, number_words  # noqa: E402


class ListeningProblem(unittest.TestCase):
    def test_bao_cum_tu_doc_lap(self):
        spoken = "Cô ấy từng tìm việc, và ông ta thuê cô. Ông ta trả lương rất hậu."
        heard = "Cô ấy từng tìm việc và ông ta thuê cô. Ông ta trả lương, ông ta trả lương rất hậu."
        self.assertIn("đọc lặp", listening_problem(spoken, heard))

    def test_bao_nuot_chu(self):
        self.assertIn("nuốt chữ", listening_problem("Cánh cửa sau nhà vẫn khóa chặt từ bên trong suốt đêm.", "Cánh cửa sau nhà suốt đêm."))

    def test_bao_khuc_im_lang(self):
        self.assertIn("nuốt chữ", listening_problem("Không một ai trả lời ông.", ""))

    def test_so_viet_bang_chu_so_la_dung(self):
        self.assertIsNone(listening_problem("Năm một nghìn chín trăm ba mươi mốt, lúc bảy giờ mười lăm.", "Năm 1931, lúc 7 giờ 15."))
        self.assertIsNone(listening_problem("Món tiền hai nghìn bảng.", "Món tiền 2.000 bảng."))

    def test_ten_rieng_nghe_khac_la_dung(self):
        self.assertIsNone(listening_problem("Ông Quôn-trâu hẹn ở Men-lớp Ga-đần Ít.", "Ông Qualtrough hẹn ở Menlove Gardens East."))

    def test_loi_goc_co_y_lap_la_dung(self):
        self.assertIsNone(listening_problem("Quôn-trâu, Quôn-trâu là ai? Tôi không biết.", "Quân Châu, Quân Châu là ai? Tôi không biết."))


class NumberWords(unittest.TestCase):
    def test_cach_doc(self):
        for digits, words in (("0", "không"), ("15", "mười lăm"), ("21", "hai mươi mốt"), ("105", "một trăm lẻ năm"), ("1931", "một nghìn chín trăm ba mươi mốt"), ("2000", "hai nghìn")):
            self.assertEqual(number_words(digits), words)


class BestTake(unittest.TestCase):
    def test_dung_ngay_khi_dat(self):
        takes = iter([Take("a", "đọc lặp: x", 0.9), Take("b", None, 0.8), Take("c", None, 1.0)])
        self.assertEqual(best_take(lambda: next(takes)).audio, "b")
        self.assertEqual(next(takes).audio, "c")

    def test_qua_ba_lan_thi_giu_ban_khop_nhat_kem_loi(self):
        takes = iter([Take("a", "đọc lặp: 1", 0.6), Take("b", "đọc lặp: 2", 0.9), Take("c", "nuốt chữ: 3", 0.2), Take("d", None, 1.0)])
        self.assertEqual(best_take(lambda: next(takes)), Take("b", "đọc lặp: 2", 0.9))
        self.assertEqual(next(takes).audio, "d")


if __name__ == "__main__":
    unittest.main()
