import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { Users } from 'lucide-react';
import { CatalogSelect } from '@/components/catalog-select';
import { SubmitButton } from '@/components/submit-button';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { createSpaceAction } from '@/lib/collab/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function NewSpacePage() {
  const supabase = await createSupabaseServerClient();
  const kinds = await fetchCatalogOptions(supabase, 'space_kind');
  // «Familia» sigue siendo lo que se propone, como antes; si ya no está, el primero de la lista.
  const defaultKind = (kinds.find((k) => k.behavior === 'family') ?? kinds[0])?.id;

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-purple/10">
            <Users className="h-5 w-5 text-ff-purple" aria-hidden="true" />
          </div>
          <CardTitle>Crear espacio compartido</CardTitle>
          <CardDescription>
            Invita a tu pareja, familia o compañeros a ver sus finanzas juntos
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createSpaceAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nombre del espacio</Label>
              <Input id="name" name="name" required placeholder="Familia Pérez" />
            </div>
            <CatalogSelect
              kind="space_kind"
              name="kind_id"
              label="Tipo"
              options={kinds}
              defaultValue={defaultKind}
              required
            />
            <SubmitButton className="w-full">Crear espacio</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
