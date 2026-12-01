import { Bone } from "@/components/skeletons";

export default function Loading() {
  return (
    <div className="space-y-6" aria-busy>
      <div className="space-y-3">
        <Bone className="h-3 w-24" />
        <Bone className="h-14 w-56" />
      </div>
      <Bone className="h-14 w-full rounded-2xl" />
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="glass overflow-hidden rounded-2xl">
            <Bone className="aspect-video w-full !rounded-none" />
            <div className="space-y-2 p-4">
              <Bone className="h-3 w-1/3" />
              <Bone className="h-4 w-4/5" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
