import type { APIRoute } from 'astro';
import { getCities, searchCities } from '../../lib/cities';

export const GET: APIRoute = async ({ url }) => {
  try {
    const id = url.searchParams.get('id');
    if (id) {
      const city = (await getCities()).find((item) => item.id === id);
      return Response.json(city ?? null);
    }
    return Response.json(await searchCities(url.searchParams.get('q') ?? ''));
  } catch (error) {
    console.error('Unable to search the GeoNames dataset:', error);
    return Response.json({ error: 'City data is unavailable. Check the server setup.' }, { status: 500 });
  }
};
