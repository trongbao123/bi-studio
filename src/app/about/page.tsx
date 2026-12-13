import type { Metadata } from "next";
import { PublicPage } from "@/components/public-page";
import { DRAGON_MODEL_CREDIT, dragonCreditLine } from "@/lib/scene3d/xianxia/credits";

export const metadata: Metadata = { title: "Giới thiệu" };

export default function AboutPage() {
  return (
    <PublicPage title="Giới thiệu">
      <p>
        Bi-Studio là công cụ nội bộ quản lý các kênh YouTube của chủ sở hữu. Công cụ giúp chủ kênh viết truyện, dựng video (giọng đọc, hình minh hoạ, phụ đề) và
        đăng video lên chính các kênh YouTube của mình theo lịch.
      </p>
      <p>Công cụ chỉ dành cho chủ kênh sử dụng, không cung cấp cho người dùng khác và không thu thập dữ liệu của khán giả.</p>
      <h2>About (English)</h2>
      <p>
        Bi-Studio is an internal tool for managing the owner&apos;s own YouTube channels. It helps the owner write stories, produce videos (narration, illustrations,
        subtitles) and upload them to the owner&apos;s own YouTube channels on a schedule. It is used only by the owner.
      </p>
      <h2>Credits</h2>
      <p>{dragonCreditLine()}</p>
      <p>
        <a href={DRAGON_MODEL_CREDIT.sourceUrl} rel="noopener noreferrer" className="underline">
          {DRAGON_MODEL_CREDIT.title}
        </a>
        {" · "}
        <a href={DRAGON_MODEL_CREDIT.licenseUrl} rel="noopener noreferrer" className="underline">
          {DRAGON_MODEL_CREDIT.license}
        </a>
      </p>
    </PublicPage>
  );
}
