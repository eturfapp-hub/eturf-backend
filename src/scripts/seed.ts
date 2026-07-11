import mongoose from 'mongoose';
import { connectDB } from '../config/database';
import { User } from '../models/User.model';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { Slot } from '../models/Slot.model';

async function seed() {
  console.log('🌱 Starting database seeding...');
  await connectDB();

  // Clean existing collections to avoid duplicates/conflicts during demo seeding
  console.log('🧹 Clearing old seed user data...');
  await User.deleteMany({ email: { $in: ['admin@example.com', 'owner@example.com', 'player@example.com'] } });
  
  // Create Seed Users
  console.log('👤 Creating users...');
  const admin = await User.create({
    email: 'admin@example.com',
    name: 'Demo Admin',
    role: 'admin',
    isVerified: true,
    referralCode: 'PITCH-ADMIN-01',
    phone: '01700000001',
    firebaseUid: 'mock-uid-admin-01',
  });

  const owner = await User.create({
    email: 'owner@example.com',
    name: 'Demo Owner',
    role: 'owner',
    isVerified: true,
    referralCode: 'PITCH-OWNER-01',
    hasOwnerAccount: true,
    phone: '01700000002',
    firebaseUid: 'mock-uid-owner-01',
  });

  const player = await User.create({
    email: 'player@example.com',
    name: 'Demo Player',
    username: 'demo_player',
    role: 'player',
    isVerified: true,
    referralCode: 'PITCH-PLAYR-01',
    phone: '01700000003',
    firebaseUid: 'mock-uid-player-01',
    address: { street: 'House 12, Road 5', area: 'Banani', city: 'Dhaka', landmark: 'Near Kemal Ataturk Ave' },
    location: { type: 'Point', coordinates: [90.4043, 23.7937] },
  });

  console.log(`Users seeded successfully:
  - Admin: admin@example.com
  - Owner: owner@example.com
  - Player: player@example.com
  `);

  // Clear existing venues, pitches, slots by this owner to prevent infinite growth
  const oldVenues = await Venue.find({ ownerId: owner._id }).select('_id');
  const venueIds = oldVenues.map(v => v._id);
  await Venue.deleteMany({ ownerId: owner._id });
  await Pitch.deleteMany({ venueId: { $in: venueIds } });
  await Slot.deleteMany({ venueId: { $in: venueIds } });

  // Create Venues
  console.log('🏟️ Seeding venues and pitches...');
  const venue1 = await Venue.create({
    ownerId: owner._id,
    name: 'Bashundhara Elite Turf',
    description: 'Premier artificial football turf located in Bashundhara, Dhaka. Offers state-of-the-art facilities, washrooms, parking, and high-intensity floodlights.',
    address: 'Block I, Bashundhara R/A, Dhaka',
    addressDetails: { street: 'Block I, Road 3', area: 'Bashundhara R/A', city: 'Dhaka', landmark: 'Near Jamuna Future Park' },
    city: 'Dhaka',
    location: { type: 'Point', coordinates: [90.4254, 23.8203] },
    coverImage: 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800',
    images: [
      'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800',
      'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800'
    ],
    amenities: ['parking', 'washroom', 'canteen', 'floodlights', 'changing_room'],
    dayRate: 1500,
    nightRate: 2000,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
  });

  const venue2 = await Venue.create({
    ownerId: owner._id,
    name: 'Dhanmondi Arena',
    description: 'Premium indoor and outdoor sporting complex in Dhanmondi. Features artificial grass pitches perfect for 5-a-side and 7-a-side games.',
    address: 'Road 27, Dhanmondi, Dhaka',
    addressDetails: { street: 'Road 27, House 14', area: 'Dhanmondi', city: 'Dhaka', landmark: 'Near Rabindra Sarobar' },
    city: 'Dhaka',
    location: { type: 'Point', coordinates: [90.3734, 23.7461] },
    coverImage: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800',
    images: [
      'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800'
    ],
    amenities: ['parking', 'washroom', 'floodlights'],
    dayRate: 1600,
    nightRate: 2200,
    status: 'active',
    isApproved: true,
    pitchCount: 1,
  });

  // Pitches for Bashundhara Elite Turf
  const pitch1A = await Pitch.create({
    venueId: venue1._id,
    name: 'Bashundhara Pitch A (5-a-side)',
    type: '5-a-side',
    surface: 'artificial',
    defaultDayRate: 1500,
    defaultNightRate: 2000,
    isActive: true,
  });

  const pitch1B = await Pitch.create({
    venueId: venue1._id,
    name: 'Bashundhara Pitch B (7-a-side)',
    type: '7-a-side',
    surface: 'grass',
    defaultDayRate: 1800,
    defaultNightRate: 2400,
    isActive: true,
  });

  // Pitches for Dhanmondi Arena
  const pitch2A = await Pitch.create({
    venueId: venue2._id,
    name: 'Dhanmondi Pitch A (5-a-side)',
    type: '5-a-side',
    surface: 'artificial',
    defaultDayRate: 1600,
    defaultNightRate: 2200,
    isActive: true,
  });

  console.log('📅 Generating slots for the next 7 days...');
  const pitches = [
    { pitch: pitch1A, venue: venue1 },
    { pitch: pitch1B, venue: venue1 },
    { pitch: pitch2A, venue: venue2 },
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

  const slotsToCreate = [];
  const today = new Date();

  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const dateStr = d.toISOString().split('T')[0]; // YYYY-MM-DD

    for (const p of pitches) {
      for (const sh of slotHours) {
        const price = sh.isNight ? p.pitch.defaultNightRate : p.pitch.defaultDayRate;
        slotsToCreate.push({
          pitchId: p.pitch._id,
          venueId: p.venue._id,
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

  await Slot.insertMany(slotsToCreate);
  console.log(`✅ Seeded ${slotsToCreate.length} slots successfully!`);

  console.log('🎉 Seeding completed successfully!');
  await mongoose.disconnect();
}

seed().catch(err => {
  console.error('❌ Seeding failed:', err);
  process.exit(1);
});
