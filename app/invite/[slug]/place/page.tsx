import PersonalPlace from "@/components/PersonalPlace";

export default async function Place({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PersonalPlace key={slug} slug={slug} />;
}
