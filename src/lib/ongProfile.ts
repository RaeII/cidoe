/**
 * Perfil da ONG no modal de contribuição: snapshot da cena (`Ong`: id, nome, logo) + perfil público da API
 * (`PublicOng`, `GET /ong`). Sem perfil (carregando, falha ou rota ausente) → só nome e logo.
 * Campos e estados em [[html-components#Dados da ONG]].
 */
import type { Ong } from "@/api/donationApi";
import type { PublicOng } from "@/api/ongApi";
import { formatBRL } from "@/lib/unlock";

export type OngProfile = {
  id: number;
  name: string;
  /** "Cidade, UF"; "" sem cidade. */
  city: string;
  /** `bio`; "" sem ela. Lista corta em 2 linhas. */
  bio: string;
  /** Logo, senão 1ª foto; null → iniciais. */
  thumb: string | null;
  /** Até 3 fotos da galeria. */
  photos: { src: string; alt: string }[];
  /** Números do perfil, como no `OngProfileDialog` (resgatados some se nulo, recebidos se 0): [valor, rótulo]. */
  stats: [string, string][];
  /** Recebedor no app do banco. Pré-lançamento simula; na main vem de `PixCharge.receiverName`. */
  bank: string;
};

export function ongProfile(ong: Ong, api?: PublicOng): OngProfile {
  const rescued = api?.rescued_animals;
  const received = api?.received ?? 0;
  const stats: [string, string][] = [];
  if (rescued != null) stats.push([rescued.toLocaleString("pt-BR"), "animais resgatados"]);
  if (received) stats.push([formatBRL(received), "recebidos pelo Cidoe"]);
  return {
    id: ong.id,
    name: ong.name,
    city: api?.city ? `${api.city.name}, ${api.city.uf}` : "",
    bio: api?.bio ?? "",
    thumb: (api ? api.profile_image || api.images[0]?.url : ong.profile_image) || null,
    photos: (api?.images ?? []).slice(0, 3).map(({ url }, i) => ({ src: url, alt: `Foto ${i + 1} de ${ong.name}` })),
    stats,
    bank: ong.name.toUpperCase(),
  };
}
