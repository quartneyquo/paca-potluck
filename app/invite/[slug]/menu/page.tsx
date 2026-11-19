import Invite from "@/components/Invite";
export default async function MenuPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <Invite key={slug} slug={slug} menuOnly />;
}
