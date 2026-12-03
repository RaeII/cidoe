import { http } from "./http";

/** Perfil público da ONG (`GET /ong/:id` e `GET /ong`). Só ONG ativa; inativa ou ausente → 404. */
export type PublicOng = {
  id: number;
  name: string;
  /** Logo: data URI até 400 px. */
  profile_image: string | null;
  /** Até 200 caracteres. */
  bio: string | null;
  city: { id: number; name: string; uf: string } | null;
  rescued_animals: number | null;
  founded_year: number | null;
  instagram_url: string | null;
  facebook_url: string | null;
  tiktok_url: string | null;
  /** Até 6, menor número primeiro; a 1ª é a capa. `url` pronta para `<img>`. */
  images: { number: number; url: string }[];
  /** R$ recebidos pelo Cidoe: soma das contribuições ativas para a ONG. */
  received: number;
};

// O back devolve a foto como "/api/ong/…"; com a API em outro domínio (VITE_API_URL), troca o prefixo.
const withBase = (ong: PublicOng): PublicOng => ({
  ...ong,
  images: ong.images.map((image) => ({ ...image, url: `${http.defaults.baseURL}${image.url.replace(/^\/api/, "")}` })),
});

export async function fetchOng(id: number, signal?: AbortSignal): Promise<PublicOng> {
  const { data } = await http.get<{ data: PublicOng }>(`/ong/${id}`, { signal });
  return withBase(data.data);
}

/** ONGs ativas, por nome: lista do modal Contribuir. */
export async function fetchOngs(signal?: AbortSignal): Promise<PublicOng[]> {
  const { data } = await http.get<{ data: PublicOng[] }>("/ong", { signal });
  return data.data.map(withBase);
}
