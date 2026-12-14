import RozpisApp from "@/components/RozpisApp";

export default async function TenantAppPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <RozpisApp restaurantSlug={slug} />;
}
