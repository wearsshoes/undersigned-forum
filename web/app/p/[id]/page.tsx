import Read from "../../../lib/Read";
export const dynamic = "force-static"; export const generateStaticParams = () => [];
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <Read id={Number((await params).id)} />; }
