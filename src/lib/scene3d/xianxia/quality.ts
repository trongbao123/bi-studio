/** Núm chất lượng dựng cảnh tu tiên; lib không biết tier hay thiết bị. */
export interface RenderQuality {
  /** Bật chuỗi hậu kỳ (bloom, grade...). */
  postFx: boolean;
  /** Mật độ hạt, 0..1. */
  particleDensity: number;
  /** Tỉ lệ độ phân giải bloom so với khung, 0..1. */
  bloomScale: number;
  /** Mức chi tiết đỉnh nhân vật, 0..1. */
  actorDetail: number;
  /** Ảnh tĩnh (vẽ một lần): cảnh giữ chi tiết đầy đủ dù mật độ hạt đã hạ. */
  still?: boolean;
}

/** Chất lượng khi dựng phim: đủ hậu kỳ, đủ hạt. */
export const FILM_QUALITY: RenderQuality = { postFx: true, particleDensity: 1, bloomScale: 0.5, actorDetail: 1 };

/** Ảnh tĩnh chỉ cần 40% hạt so với khung phim. */
export const STILL_PARTICLE_FACTOR = 0.4;

/** Chất lượng cho ảnh tĩnh: giữ mọi núm, giảm mật độ hạt theo `STILL_PARTICLE_FACTOR` và đánh dấu `still`. */
export function stillQuality(q: RenderQuality): RenderQuality {
  return { ...q, particleDensity: q.particleDensity * STILL_PARTICLE_FACTOR, still: true };
}
