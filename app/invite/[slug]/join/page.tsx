import SharedPlace from "@/components/SharedPlace";

export default async function Join({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <SharedPlace key={slug} slug={slug} />;
}
