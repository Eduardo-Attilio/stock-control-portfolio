import { Button } from "@/components/ui/button";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

type Props = {
    fallbackUrl: string;
}

export const BackButton = ({ fallbackUrl }: Props) => {
    return (
        <Button asChild variant="ghost">
            <Link href={fallbackUrl} aria-label="Voltar"><ArrowLeftIcon /></Link>
        </Button>
    );
}
