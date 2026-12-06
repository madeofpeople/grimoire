// People listed in the People tab. Placeholder entries for prototyping.
// date: YYYY-MM-DD, time: HH:MM (local birth time), place: label shown in the
// list, cityId: GeoNames id (search /api/cities?q=... to find one). 2643743 = London.

export interface Person {
  name: string;
  date: string;
  time: string;
  place: string;
  cityId: string;
  tz?: string;
  lat?: number;
  lon?: number;
}

export const people: Person[] = [
  { name: 'Person A', date: '1979-03-14', time: '08:30', place: 'London', cityId: '2643743', tz: 'Europe/London', lat: 51.5074, lon: -0.1278 },
  { name: 'Person B', date: '1985-07-02', time: '22:15', place: 'London', cityId: '2643743', tz: 'Europe/London', lat: 51.5074, lon: -0.1278 },
  { name: 'Person C', date: '1992-11-23', time: '04:45', place: 'London', cityId: '2643743', tz: 'Europe/London', lat: 51.5074, lon: -0.1278 },
];
