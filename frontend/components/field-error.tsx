type Props = { errors?: string[]; id?: string }

export function FieldError({ errors, id }: Props) {
    if (!errors) return null;
    return <p id={id} className="wrap-anywhere text-sm font-medium text-destructive">{errors[0]}</p>;
}
