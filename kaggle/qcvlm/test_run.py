import contextlib
import io
import unittest

import run

SECRET_TEMPLATE = "[qc.chunk] {{count}}|{{step}}|{{t0}}|{{t1}}|{{narration}}|{{context}}"


class RequireChunkTemplate(unittest.TestCase):
    """AC-5: thiếu template thì kernel thoát mã 6; log không bao giờ chứa template."""

    def test_thieu_template_thoat_ma_6(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output), self.assertRaises(SystemExit) as raised:
            run.require_chunk_template({"prompts": {}})
        self.assertEqual(raised.exception.code, 6)
        self.assertIn("MTS_NO_PROMPT", output.getvalue())

    def test_co_template_tra_nguyen_va_khong_log(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            template = run.require_chunk_template({"prompts": {"qc.chunk": SECRET_TEMPLATE}})
        self.assertEqual(template, SECRET_TEMPLATE)
        self.assertEqual(output.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
