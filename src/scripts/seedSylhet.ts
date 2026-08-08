import mongoose from 'mongoose';
import { connectDB } from '../config/database';
import { User } from '../models/User.model';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { Slot } from '../models/Slot.model';

// Additive-only: creates Sylhet venues/pitches/slots without touching any existing data.
// Unlike seed.ts, this never deletes anything — safe to run against a populated DB.
async function seedSylhet() {
  console.log('🌱 Seeding Sylhet venues...');
  await connectDB();

  const owner = await User.findOne({ role: 'owner' });
  if (!owner) {
    throw new Error('No owner user found — run the main seed script first, or create an owner manually.');
  }

  const venue1 = await Venue.create({
    ownerId: owner._id,
    name: 'Sylhet Riverside Turf',
    description:
      'Well-maintained artificial turf by the Surma riverside in Zindabazar. Floodlit pitches, parking, and changing rooms for evening matches.',
    address: 'Kajalshah Road, Zindabazar, Sylhet',
    addressDetails: { street: 'Kajalshah Road', area: 'Zindabazar', city: 'Sylhet', landmark: 'Near Surma Bridge' },
    city: 'Sylhet',
    location: { type: 'Point', coordinates: [91.8709, 24.8967] },
    coverImage: 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800',
    images: [
      'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800',
      'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800',
    ],
    amenities: ['parking', 'washroom', 'floodlights', 'changing_room'],
    dayRate: 1200,
    nightRate: 1600,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
    avgRating: 0,
    totalReviews: 0,
    occupancyRate: 0,
    totalRevenue: 0,
  });

  const venue2 = await Venue.create({
    ownerId: owner._id,
    name: 'Shahjalal Sports Arena',
    description:
      'Modern multi-pitch sports arena near Shahjalal Upashahar with a synthetic 5-a-side pitch and an indoor futsal court.',
    address: 'Airport Road, Shahjalal Upashahar, Sylhet',
    addressDetails: { street: 'Airport Road', area: 'Shahjalal Upashahar', city: 'Sylhet', landmark: 'Near Upashahar Point' },
    city: 'Sylhet',
    location: { type: 'Point', coordinates: [91.8352, 24.9077] },
    coverImage: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800',
    images: ['https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800'],
    amenities: ['parking', 'washroom', 'canteen', 'floodlights'],
    dayRate: 1300,
    nightRate: 1700,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
    avgRating: 0,
    totalReviews: 0,
    occupancyRate: 0,
    totalRevenue: 0,
  });

  const pitch1A = await Pitch.create({ venueId: venue1._id, name: 'Riverside Pitch A (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1200, defaultNightRate: 1600, isActive: true });
  const pitch1B = await Pitch.create({ venueId: venue1._id, name: 'Riverside Pitch B (7-a-side)', type: '7-a-side', surface: 'grass', defaultDayRate: 1500, defaultNightRate: 1900, isActive: true });
  const pitch2A = await Pitch.create({ venueId: venue2._id, name: 'Shahjalal Pitch A (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1300, defaultNightRate: 1700, isActive: true });
  const pitch2B = await Pitch.create({ venueId: venue2._id, name: 'Shahjalal Futsal Court (Indoor)', type: '5-a-side', surface: 'futsal', defaultDayRate: 1400, defaultNightRate: 1800, isActive: true });

  const pitchList = [
    { pitch: pitch1A, venue: venue1 },
    { pitch: pitch1B, venue: venue1 },
    { pitch: pitch2A, venue: venue2 },
    { pitch: pitch2B, venue: venue2 },
  ];

  const slotHours = [
    { start: '08:00', end: '09:00', isNight: false },
    { start: '09:00', end: '10:00', isNight: false },
    { start: '10:00', end: '11:00', isNight: false },
    { start: '15:00', end: '16:00', isNight: false },
    { start: '16:00', end: '17:00', isNight: false },
    { start: '17:00', end: '18:00', isNight: false },
    { start: '18:00', end: '19:00', isNight: true },
    { start: '19:00', end: '20:00', isNight: true },
    { start: '20:00', end: '21:00', isNight: true },
    { start: '21:00', end: '22:00', isNight: true },
  ];

  const today = new Date();
  const slotsToInsert: any[] = [];

  for (let offset = 0; offset <= 13; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    const dateStr = d.toISOString().split('T')[0];

    for (const item of pitchList) {
      for (const sh of slotHours) {
        const price = sh.isNight ? item.pitch.defaultNightRate : item.pitch.defaultDayRate;
        slotsToInsert.push({
          pitchId: item.pitch._id,
          venueId: item.venue._id,
          date: dateStr,
          startTime: sh.start,
          endTime: sh.end,
          durationMinutes: 60,
          price,
          isNightRate: sh.isNight,
          status: 'available',
        });
      }
    }
  }

  const createdSlots = await Slot.insertMany(slotsToInsert);

  console.log(`✅ Created 2 Sylhet venues, 4 pitches, and ${createdSlots.length} slots (owner: ${owner.email ?? owner._id}).`);

  await mongoose.disconnect();
  process.exit(0);
}

seedSylhet().catch((err) => {
  console.error('❌ Sylhet seeding failed:', err);
  process.exit(1);
});
