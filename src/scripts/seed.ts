import mongoose from 'mongoose';
import { connectDB } from '../config/database';
import { User } from '../models/User.model';
import { Venue } from '../models/Venue.model';
import { Pitch } from '../models/Pitch.model';
import { Slot } from '../models/Slot.model';
import { Booking } from '../models/Booking.model';
import { Review } from '../models/Review.model';
import { OwnerApplication } from '../models/OwnerApplication.model';
import { PricingChangeRequest } from '../models/PricingChangeRequest.model';
import { PayoutMethod } from '../models/PayoutMethod.model';
import { Friendship } from '../models/Friendship.model';
import { Notification } from '../models/Notification.model';
import { PlatformConfig } from '../models/PlatformConfig.model';
import { Promotion } from '../models/Promotion.model';
import { Referral } from '../models/Referral.model';
import { StaffAssignment } from '../models/StaffAssignment.model';
import { Device } from '../models/Device.model';
import { PointHistory } from '../models/PointHistory.model';

async function seed() {
  console.log('🌱 Starting expanded database seeding...');
  await connectDB();

  console.log('🧹 Purging all demo domain collections...');
  await User.deleteMany({
    $or: [
      {
        email: {
          $in: [
            'admin@example.com',
            'eturfapp@gmail.com',
            'owner@example.com',
            'owner2@example.com',
            'owner3@example.com',
            'owner4@example.com',
            'staff_manager@example.com',
            'staff_ops@example.com',
            'staff_manager2@example.com',
            'staff_cashier@example.com',
            'player@example.com',
            'player2@example.com',
            'player3@example.com',
            'player4@example.com',
            'player5@example.com',
            'player6@example.com',
            'player7@example.com',
            'player8@example.com',
            'applicant@example.com',
            'applicant2@example.com',
          ],
        },
      },
      { firebaseUid: { $regex: /^mock-uid-/ } },
      { referralCode: { $regex: /^PITCH-/ } },
    ],
  });
  await PlatformConfig.deleteMany({});
  await Promotion.deleteMany({});
  await Venue.deleteMany({});
  await Pitch.deleteMany({});
  await Slot.deleteMany({});
  await Booking.deleteMany({});
  await Review.deleteMany({});
  await OwnerApplication.deleteMany({});
  await PricingChangeRequest.deleteMany({});
  await PayoutMethod.deleteMany({});
  await Referral.deleteMany({});
  await Friendship.deleteMany({});
  await StaffAssignment.deleteMany({});
  await Device.deleteMany({});
  try {
    await Device.collection.dropIndexes();
  } catch (err) {
    // Ignore if collection doesn't exist
  }
  await Device.syncIndexes();
  await PointHistory.deleteMany({});
  try {
    await Friendship.collection.dropIndex('participants_1');
  } catch (err) {
    // Ignore if index doesn't exist
  }
  await Notification.deleteMany({});

  // 1. Platform Configuration
  console.log('⚙️ Seeding platform config...');
  await PlatformConfig.create({
    commissionRate: 0.15,
    paymentExpiryMinutes: 15,
    nightRateStartHour: 18,
    referralRewardBDT: 50,
    maxReviewPhotos: 5,
    reviewSubCategories: ['Authenticity', 'Visibility', 'Hygiene', 'Facility', 'Service'],
    supportPhone: '+8801700000000',
    maintenanceMode: false,
    appVersion: {
      ios: '1.2.0',
      android: '1.2.0',
      forceUpdate: false,
    },
  });

  // 2. Promotions
  console.log('🎟️ Seeding promotions...');
  await Promotion.create([
    {
      code: 'WELCOME100',
      title: 'Welcome Discount',
      subtitle: 'Flat 100 BDT off on your first turf booking',
      discount: 100,
      type: 'fixed',
      maxUses: 1000,
      usedCount: 142,
      isActive: true,
      scope: 'global',
      isPublic: true,
    },
    {
      code: 'ETURF50',
      title: '50% Weekend Cashback',
      subtitle: 'Get up to 50% discount on night slots',
      discount: 50,
      type: 'percentage',
      maxUses: 500,
      usedCount: 230,
      isActive: true,
      scope: 'global',
      isPublic: true,
    },
    {
      code: 'TURFWARS',
      title: 'Tournament Special',
      subtitle: '200 BDT off on multi-slot bookings',
      discount: 200,
      type: 'fixed',
      maxUses: 200,
      usedCount: 45,
      isActive: true,
      scope: 'global',
      isPublic: true,
    },
  ]);

  // 3. System Users (16 Accounts across Roles)
  console.log('👤 Seeding 16 users across Admin, Owner, Staff, Player roles...');
  const admin = await User.create({
    email: 'eturfapp@gmail.com',
    name: 'Super Admin',
    username: 'admin',
    role: 'admin',
    isVerified: true,
    phone: '01700000001',
    firebaseUid: 'mock-uid-admin-01',
    referralCode: 'PITCH-ADMIN-01',
    city: 'Sylhet',
  });

  const owner1 = await User.create({
    email: 'owner@example.com',
    name: 'Mahbubur Rahman',
    username: 'mahbub_owner',
    role: 'owner',
    isVerified: true,
    status: 'active',
    phone: '+8801700000002',
    firebaseUid: 'mock-uid-owner-01',
    referralCode: 'PITCH-OWNER-01',
    avatar: { publicId: 'eturf/seed/owner1', url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400' },
    city: 'Dhaka',
    address: { street: 'House 45, Road 11', area: 'Banani', city: 'Dhaka', landmark: 'Near Banani Super Market' },
  });

  const owner2 = await User.create({
    email: 'owner2@example.com',
    name: 'Tanvir Hossain',
    username: 'tanvir_owner',
    role: 'owner',
    isVerified: true,
    status: 'active',
    phone: '+8801700000004',
    firebaseUid: 'mock-uid-owner-02',
    referralCode: 'PITCH-OWNER-02',
    avatar: { publicId: 'eturf/seed/owner2', url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=400' },
    city: 'Dhaka',
    address: { street: 'Sector 3, Road 7', area: 'Uttara', city: 'Dhaka', landmark: 'Near Rajlakshmi' },
  });

  const owner3 = await User.create({
    email: 'owner3@example.com',
    name: 'Rahimul Islam',
    username: 'rahim_owner',
    role: 'owner',
    isVerified: true,
    status: 'active',
    phone: '+8801700000015',
    firebaseUid: 'mock-uid-owner-03',
    referralCode: 'PITCH-OWNER-03',
    avatar: { publicId: 'eturf/seed/owner3', url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=400' },
    city: 'Dhaka',
    address: { street: 'Road 53, House 12', area: 'Gulshan 2', city: 'Dhaka', landmark: 'Near Pink City' },
  });

  const owner4 = await User.create({
    email: 'owner4@example.com',
    name: 'Chittagong Sports Ltd',
    username: 'ctg_sports_owner',
    role: 'owner',
    isVerified: true,
    status: 'active',
    phone: '+8801800000001',
    firebaseUid: 'mock-uid-owner-04',
    referralCode: 'PITCH-OWNER-04',
    city: 'Chattogram',
    address: { street: 'Agrabad C/A', area: 'Agrabad', city: 'Chattogram', landmark: 'Near World Trade Center' },
  });

  // Staff Users — no longer have employerId or permissions on User model
  const staffManager1 = await User.create({
    email: 'staff_manager@example.com',
    name: 'Kamrul Hasan (Manager)',
    username: 'kamrul_manager',
    role: 'staff',
    isVerified: true,
    status: 'active',
    phone: '+8801700000010',
    firebaseUid: 'mock-uid-staff-01',
    referralCode: 'PITCH-STAFF-01',
    city: 'Dhaka',
  });

  const staffOps1 = await User.create({
    email: 'staff_ops@example.com',
    name: 'Sabbir Ahmed (Ops)',
    username: 'sabbir_ops',
    role: 'staff',
    isVerified: true,
    status: 'active',
    phone: '+8801700000011',
    firebaseUid: 'mock-uid-staff-02',
    referralCode: 'PITCH-STAFF-02',
    city: 'Dhaka',
  });

  const staffManager2 = await User.create({
    email: 'staff_manager2@example.com',
    name: 'Asif Iqbal (Uttara Manager)',
    username: 'asif_manager',
    role: 'staff',
    isVerified: true,
    status: 'active',
    phone: '+8801700000012',
    firebaseUid: 'mock-uid-staff-03',
    referralCode: 'PITCH-STAFF-03',
    city: 'Dhaka',
  });

  const staffCashier3 = await User.create({
    email: 'staff_cashier@example.com',
    name: 'Farhan Kabir (Gulshan Desk)',
    username: 'farhan_desk',
    role: 'staff',
    isVerified: true,
    status: 'active',
    phone: '+8801700000013',
    firebaseUid: 'mock-uid-staff-04',
    referralCode: 'PITCH-STAFF-04',
    city: 'Dhaka',
  });

  // Players
  const player1 = await User.create({
    email: 'player@example.com',
    name: 'Arafat Rahman',
    username: 'arafat_striker',
    role: 'player',
    isVerified: true,
    phone: '01700000003',
    firebaseUid: 'mock-uid-player-01',
    referralCode: 'PITCH-PLAYR-01',
    totalPoints: 240,
    totalBookings: 14,
    avatar: { publicId: 'eturf/seed/player1', url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=400' },
    address: { street: 'House 12, Road 5', area: 'Banani', city: 'Dhaka', landmark: 'Near Kemal Ataturk Ave' },
    location: { type: 'Point', coordinates: [90.4043, 23.7937] },
  });

  const player2 = await User.create({
    email: 'player2@example.com',
    name: 'Rahim Chowdhury',
    username: 'rahim_gk',
    role: 'player',
    isVerified: true,
    phone: '01700000005',
    firebaseUid: 'mock-uid-player-02',
    referralCode: 'PITCH-PLAYR-02',
    referredBy: player1._id,
    totalPoints: 90,
    totalBookings: 6,
    avatar: { publicId: 'eturf/seed/player2', url: 'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=crop&q=80&w=400' },
    address: { street: 'Road 27, House 88', area: 'Dhanmondi', city: 'Dhaka', landmark: 'Near Rapa Plaza' },
    location: { type: 'Point', coordinates: [90.3734, 23.7461] },
  });

  const player3 = await User.create({
    email: 'player3@example.com',
    name: 'Naimul Islam',
    username: 'naimul_winger',
    role: 'player',
    isVerified: true,
    phone: '01700000006',
    firebaseUid: 'mock-uid-player-03',
    referralCode: 'PITCH-PLAYR-03',
    totalPoints: 40,
    totalBookings: 3,
    city: 'Dhaka',
  });

  const player4 = await User.create({
    email: 'player4@example.com',
    name: 'Shakib Al-Hasan',
    username: 'shakib_playmaker',
    role: 'player',
    isVerified: true,
    phone: '01700000007',
    firebaseUid: 'mock-uid-player-04',
    referralCode: 'PITCH-PLAYR-04',
    totalPoints: 180,
    totalBookings: 9,
    avatar: { publicId: 'eturf/seed/player4', url: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&q=80&w=400' },
    city: 'Dhaka',
    address: { street: 'Road 11', area: 'Gulshan 1', city: 'Dhaka', landmark: 'Near DCC Market' },
    location: { type: 'Point', coordinates: [90.4162, 23.7806] },
  });

  const player5 = await User.create({
    email: 'player5@example.com',
    name: 'Tariq Ziyad',
    username: 'tariq_defender',
    role: 'player',
    isVerified: true,
    phone: '01700000008',
    firebaseUid: 'mock-uid-player-05',
    referralCode: 'PITCH-PLAYR-05',
    totalPoints: 60,
    totalBookings: 4,
    city: 'Dhaka',
  });

  const player6 = await User.create({
    email: 'player6@example.com',
    name: 'Zubair Hossain',
    username: 'zubair_midfield',
    role: 'player',
    isVerified: true,
    phone: '01800000002',
    firebaseUid: 'mock-uid-player-06',
    referralCode: 'PITCH-PLAYR-06',
    totalPoints: 100,
    totalBookings: 5,
    city: 'Chattogram',
    location: { type: 'Point', coordinates: [91.8123, 22.3475] },
  });

  const applicantUser = await User.create({
    email: 'applicant@example.com',
    name: 'Jahidul Alam',
    role: 'player',
    isVerified: true,
    phone: '01700000009',
    firebaseUid: 'mock-uid-applicant-01',
    referralCode: 'PITCH-APPLI-01',
  });

  const applicant2User = await User.create({
    email: 'applicant2@example.com',
    name: 'Mehedi Hasan',
    role: 'player',
    isVerified: true,
    phone: '01700000014',
    firebaseUid: 'mock-uid-applicant-02',
    referralCode: 'PITCH-APPLI-02',
  });

  // Referrals
  await Referral.create({
    referrerUid: player1._id,
    refereeUid: player2._id,
    code: 'PITCH-PLAYR-01',
    rewardAmount: 50,
    status: 'rewarded',
    rewardedAt: new Date(Date.now() - 10 * 86400000),
  });

  // 4. Venues & Pitches (6 Venues, 11 Pitches)
  console.log('🏟️ Seeding 8 venues and 15 pitches across Dhaka, Chattogram & Sylhet...');
  const venue1 = await Venue.create({
    ownerId: owner1._id,
    name: 'Bashundhara Elite Turf',
    description:
      'Premier FIFA standard artificial football turf in Bashundhara, Dhaka. Offers state-of-the-art facilities, washrooms, cafeteria, changing rooms, and high-intensity floodlights.',
    address: 'Block I, Bashundhara R/A, Dhaka',
    addressDetails: { street: 'Block I, Road 3', area: 'Bashundhara R/A', city: 'Dhaka', landmark: 'Near Jamuna Future Park' },
    city: 'Dhaka',
    location: { type: 'Point', coordinates: [90.4254, 23.8203] },
    coverImage: 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800',
    images: [
      'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800',
      'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800',
      'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800',
    ],
    amenities: ['parking', 'washroom', 'canteen', 'floodlights', 'changing_room', 'wifi'],
    dayRate: 1500,
    nightRate: 2000,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
    avgRating: 4.8,
    avgAuthenticityRating: 4.9,
    avgVisibilityRating: 4.7,
    avgHygieneRating: 4.8,
    avgFacilityRating: 4.9,
    avgServiceRating: 4.7,
    totalReviews: 18,
    occupancyRate: 78.5,
    totalRevenue: 145000,
  });

  const venue2 = await Venue.create({
    ownerId: owner1._id,
    name: 'Dhanmondi Arena',
    description:
      'Premium sporting complex in Dhanmondi. Features artificial grass pitch perfect for 5-a-side football matches with spectator sitting and refreshment booth.',
    address: 'Road 27, Dhanmondi, Dhaka',
    addressDetails: { street: 'Road 27, House 14', area: 'Dhanmondi', city: 'Dhaka', landmark: 'Near Rabindra Sarobar' },
    city: 'Dhaka',
    location: { type: 'Point', coordinates: [90.3734, 23.7461] },
    coverImage: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800',
    images: ['https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800'],
    amenities: ['parking', 'washroom', 'floodlights', 'canteen'],
    dayRate: 1600,
    nightRate: 2200,
    status: 'active',
    isApproved: true,
    pitchCount: 1,
    avgRating: 4.6,
    avgAuthenticityRating: 4.6,
    avgVisibilityRating: 4.5,
    avgHygieneRating: 4.7,
    avgFacilityRating: 4.5,
    avgServiceRating: 4.6,
    totalReviews: 11,
    occupancyRate: 65.0,
    totalRevenue: 98000,
  });

  const venue3 = await Venue.create({
    ownerId: owner2._id,
    name: 'Uttara Turf Station',
    description:
      'Modern multi-pitch arena in Sector 11, Uttara. Fully roofed and indoor option available with premium rubberized padding and night lighting.',
    address: 'Sector 11, Road 4, Uttara, Dhaka',
    addressDetails: { street: 'Sector 11, Road 4', area: 'Uttara', city: 'Dhaka', landmark: 'Near Zam Zam Tower' },
    city: 'Dhaka',
    location: { type: 'Point', coordinates: [90.3872, 23.8721] },
    coverImage: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800',
    images: ['https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800'],
    amenities: ['parking', 'washroom', 'floodlights', 'changing_room'],
    dayRate: 1400,
    nightRate: 1800,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
    avgRating: 4.5,
    totalReviews: 8,
    occupancyRate: 58.0,
    totalRevenue: 72000,
  });

  const venue4 = await Venue.create({
    ownerId: owner3._id,
    name: 'Gulshan Sky Turf Club',
    description:
      'Exclusive rooftop turf arena in Gulshan 2 offering panoramic city views, synthetic turf pitch, VIP locker rooms, and gourmet juice bar.',
    address: 'Road 53, Gulshan 2, Dhaka',
    addressDetails: { street: 'Road 53, House 12', area: 'Gulshan 2', city: 'Dhaka', landmark: 'Near Pink City Shopping Complex' },
    city: 'Dhaka',
    location: { type: 'Point', coordinates: [90.4162, 23.7915] },
    coverImage: 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800',
    images: ['https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800'],
    amenities: ['parking', 'washroom', 'canteen', 'floodlights', 'changing_room', 'wifi', 'rooftop_view'],
    dayRate: 2000,
    nightRate: 2800,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
    avgRating: 4.9,
    totalReviews: 15,
    occupancyRate: 85.0,
    totalRevenue: 210000,
  });

  const venue5 = await Venue.create({
    ownerId: owner3._id,
    name: 'Mirpur Football Arena',
    description:
      'Spacious sports hub in Mirpur 10 with natural grass 7-a-side pitch and synthetic 5-a-side court. Great for corporate tournaments.',
    address: 'Section 10, Mirpur, Dhaka',
    addressDetails: { street: 'Block C, Road 1', area: 'Mirpur 10', city: 'Dhaka', landmark: 'Near Mirpur Stadium' },
    city: 'Dhaka',
    location: { type: 'Point', coordinates: [90.3685, 23.8068] },
    coverImage: 'https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800',
    images: ['https://images.unsplash.com/photo-1575361204480-aadea25e6e68?auto=format&fit=crop&q=80&w=800'],
    amenities: ['parking', 'washroom', 'floodlights', 'canteen'],
    dayRate: 1500,
    nightRate: 2000,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
    avgRating: 4.4,
    totalReviews: 7,
    occupancyRate: 60.0,
    totalRevenue: 64000,
  });

  const venue6 = await Venue.create({
    ownerId: owner4._id,
    name: 'Chattogram Port Arena',
    description:
      'Premier commercial turf arena in Agrabad, Chattogram. Features high-intensity LED lights, sound system, and tournament stands.',
    address: 'Agrabad C/A, Chattogram',
    addressDetails: { street: 'Commercial Area, Road 2', area: 'Agrabad', city: 'Chattogram', landmark: 'Near World Trade Center' },
    city: 'Chattogram',
    location: { type: 'Point', coordinates: [91.8123, 22.3475] },
    coverImage: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800',
    images: ['https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&q=80&w=800'],
    amenities: ['parking', 'washroom', 'floodlights', 'changing_room', 'canteen'],
    dayRate: 1400,
    nightRate: 1900,
    status: 'active',
    isApproved: true,
    pitchCount: 2,
    avgRating: 4.7,
    totalReviews: 9,
    occupancyRate: 70.0,
    totalRevenue: 89000,
  });

  // Favorites linkage
  player1.favorites = [venue1._id, venue2._id, venue4._id];
  await player1.save();
  player4.favorites = [venue4._id, venue1._id];
  await player4.save();

  // 15 Pitches across 8 Venues
  const pitch1A = await Pitch.create({ venueId: venue1._id, name: 'Bashundhara Pitch A (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1500, defaultNightRate: 2000, isActive: true });
  const pitch1B = await Pitch.create({ venueId: venue1._id, name: 'Bashundhara Pitch B (7-a-side)', type: '7-a-side', surface: 'grass', defaultDayRate: 1800, defaultNightRate: 2400, isActive: true });
  const pitch2A = await Pitch.create({ venueId: venue2._id, name: 'Dhanmondi Ground (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1600, defaultNightRate: 2200, isActive: true });
  const pitch3A = await Pitch.create({ venueId: venue3._id, name: 'Uttara Court 1 (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1400, defaultNightRate: 1800, isActive: true });
  const pitch3B = await Pitch.create({ venueId: venue3._id, name: 'Uttara Indoor Arena (Futsal)', type: '5-a-side', surface: 'futsal', defaultDayRate: 1600, defaultNightRate: 2000, isActive: true });
  const pitch4A = await Pitch.create({ venueId: venue4._id, name: 'Gulshan Sky Pitch 1 (Rooftop 5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 2000, defaultNightRate: 2800, isActive: true });
  const pitch4B = await Pitch.create({ venueId: venue4._id, name: 'Gulshan Futsal Suite (Indoor)', type: '5-a-side', surface: 'futsal', defaultDayRate: 2200, defaultNightRate: 3000, isActive: true });
  const pitch5A = await Pitch.create({ venueId: venue5._id, name: 'Mirpur Pitch A (7-a-side Grass)', type: '7-a-side', surface: 'grass', defaultDayRate: 1700, defaultNightRate: 2200, isActive: true });
  const pitch5B = await Pitch.create({ venueId: venue5._id, name: 'Mirpur Pitch B (5-a-side Synthetic)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1500, defaultNightRate: 2000, isActive: true });
  const pitch6A = await Pitch.create({ venueId: venue6._id, name: 'Agrabad Port Pitch 1 (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1400, defaultNightRate: 1900, isActive: true });
  const pitch6B = await Pitch.create({ venueId: venue6._id, name: 'Agrabad Port Pitch 2 (7-a-side)', type: '7-a-side', surface: 'artificial', defaultDayRate: 1700, defaultNightRate: 2300, isActive: true });

  // Sylhet venues — current launch-city scope for the player app (see LAUNCH_CITY in the frontend).
  const venueSylhet1 = await Venue.create({
    ownerId: owner1._id,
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

  const venueSylhet2 = await Venue.create({
    ownerId: owner1._id,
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

  const pitchSylhet1A = await Pitch.create({ venueId: venueSylhet1._id, name: 'Riverside Pitch A (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1200, defaultNightRate: 1600, isActive: true });
  const pitchSylhet1B = await Pitch.create({ venueId: venueSylhet1._id, name: 'Riverside Pitch B (7-a-side)', type: '7-a-side', surface: 'grass', defaultDayRate: 1500, defaultNightRate: 1900, isActive: true });
  const pitchSylhet2A = await Pitch.create({ venueId: venueSylhet2._id, name: 'Shahjalal Pitch A (5-a-side)', type: '5-a-side', surface: 'artificial', defaultDayRate: 1300, defaultNightRate: 1700, isActive: true });
  const pitchSylhet2B = await Pitch.create({ venueId: venueSylhet2._id, name: 'Shahjalal Futsal Court (Indoor)', type: '5-a-side', surface: 'futsal', defaultDayRate: 1400, defaultNightRate: 1800, isActive: true });

  // 5. Payout Methods
  console.log('💳 Seeding owner payout methods...');
  await PayoutMethod.create([
    {
      ownerId: owner1._id,
      type: 'bank',
      isActive: true,
      isDefault: true,
      verificationStatus: 'verified',
      settlementCycle: 'Weekly',
      bankName: 'Dutch-Bangla Bank PLC',
      accountHolderName: 'Mahbubur Rahman',
      accountNumber: '110.120.45892',
      routingNumber: '090261458',
      branchName: 'Banani Branch',
    },
    {
      ownerId: owner1._id,
      type: 'bkash',
      isActive: true,
      isDefault: false,
      verificationStatus: 'verified',
      settlementCycle: 'Daily',
      mfsPhone: '01700000002',
    },
    {
      ownerId: owner2._id,
      type: 'nagad',
      isActive: true,
      isDefault: true,
      verificationStatus: 'verified',
      settlementCycle: 'Weekly',
      mfsPhone: '01700000004',
    },
    {
      ownerId: owner2._id,
      type: 'bank',
      isActive: true,
      isDefault: false,
      verificationStatus: 'pending',
      settlementCycle: 'Weekly',
      bankName: 'City Bank PLC',
      accountHolderName: 'Tanvir Hossain',
      accountNumber: '210098765432',
      routingNumber: '225270142',
      branchName: 'Uttara Branch',
    },
    {
      ownerId: owner3._id,
      type: 'bank',
      isActive: true,
      isDefault: true,
      verificationStatus: 'verified',
      settlementCycle: 'Weekly',
      bankName: 'BRAC Bank PLC',
      accountHolderName: 'Rahimul Islam',
      accountNumber: '150120394812001',
      routingNumber: '060261129',
      branchName: 'Gulshan Branch',
    },
    {
      ownerId: owner4._id,
      type: 'upay',
      isActive: true,
      isDefault: true,
      verificationStatus: 'verified',
      settlementCycle: 'Weekly',
      mfsPhone: '01800000001',
    },
  ]);

  // 6. Generating 29-Day Horizon Slots (-14 days past to +14 days future, ~3,190 Slots)
  console.log('📅 Generating 29-day slot horizon across 15 pitches (-14 days to +14 days)...');
  const pitchList = [
    { pitch: pitch1A, venue: venue1 },
    { pitch: pitch1B, venue: venue1 },
    { pitch: pitch2A, venue: venue2 },
    { pitch: pitch3A, venue: venue3 },
    { pitch: pitch3B, venue: venue3 },
    { pitch: pitch4A, venue: venue4 },
    { pitch: pitch4B, venue: venue4 },
    { pitch: pitch5A, venue: venue5 },
    { pitch: pitch5B, venue: venue5 },
    { pitch: pitch6A, venue: venue6 },
    { pitch: pitch6B, venue: venue6 },
    { pitch: pitchSylhet1A, venue: venueSylhet1 },
    { pitch: pitchSylhet1B, venue: venueSylhet1 },
    { pitch: pitchSylhet2A, venue: venueSylhet2 },
    { pitch: pitchSylhet2B, venue: venueSylhet2 },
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

  for (let offset = -14; offset <= 14; offset++) {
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

  console.log(`✅ Generated ${createdSlots.length} slots across 15 pitches.`);

  // 7. Seed Bookings & Reviews (45+ Bookings spread across past, today, future)
  console.log('🧾 Seeding 45+ bookings and 20+ detailed reviews with distributed timestamps...');
  const todayStr = today.toISOString().split('T')[0];
  const players = [player1, player2, player3, player4, player5, player6];

  let bookingCounter = 101;
  const sampleComments = [
    'Outstanding turf condition! Floodlights were bright and zero waterlogging.',
    'Very clean washrooms and polite groundskeeper staff.',
    'Rooftop breeze was fantastic! Perfect ground for 5v5 high-pace matches.',
    'Decent pitch, but parking was a bit tight during peak hours.',
    'Great experience booking through eTurf! Instant bKash confirmation.',
    'Smooth turf grass, solid goal nets, and good canteen snacks.',
    'Well maintained grass pitch. Highly recommended for weekend friendlies.',
    'Excellent lighting for night games and spacious seating.',
    'Super fast booking process and clear venue directions.',
  ];

  // A. Seed Historical Completed Bookings spread across ALL 14 past days (-14 to -1)
  // This populates all 7 days of weekly charts and enables accurate period-over-period trend comparisons.
  const pastSlotsByDate: Record<string, any[]> = {};
  createdSlots.filter(s => s.date < todayStr).forEach(s => {
    if (!pastSlotsByDate[s.date]) pastSlotsByDate[s.date] = [];
    pastSlotsByDate[s.date].push(s);
  });

  const sortedPastDates = Object.keys(pastSlotsByDate).sort();
  let completedIndex = 0;

  for (const dateKey of sortedPastDates) {
    const daySlots = pastSlotsByDate[dateKey];
    // Select 2-3 evening/night slots per day for completed bookings
    const selectedSlots = daySlots.filter(s => s.startTime >= '16:00').slice(0, 3);

    for (const slot of selectedSlots) {
      completedIndex++;
      const player = players[completedIndex % players.length];
      const venue = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.venue || venue1;
      const pitch = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.pitch || pitch1A;

      const bookingDate = new Date(`${slot.date}T${slot.startTime}:00Z`);

      const bRef = `BK-2026-00${bookingCounter++}`;
      const booking = await Booking.create({
        bookingRef: bRef,
        playerId: player._id,
        venueId: venue._id,
        pitchId: pitch._id,
        slotId: slot._id,
        venueName: venue.name,
        venueAddress: venue.address,
        pitchName: pitch.name,
        date: slot.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        totalAmount: slot.price,
        platformFee: Math.round(slot.price * 0.15),
        taxesFees: 0,
        ownerPayout: Math.round(slot.price * 0.85),
        status: 'completed',
        paymentStatus: 'paid',
        paymentMethod: completedIndex % 5 === 0 ? 'cash' : completedIndex % 2 === 0 ? 'bkash' : 'nagad',
        paymentRef:
          completedIndex % 5 === 0
            ? undefined
            : `${completedIndex % 2 === 0 ? 'BKASH' : 'NAGAD'}-TRX-${880000 + completedIndex}`,
        hasReview: completedIndex % 2 === 0,
        isManual: completedIndex % 5 === 0,
        createdAt: bookingDate,
        updatedAt: bookingDate,
      });

      slot.status = 'booked';
      slot.bookingId = booking._id;
      await slot.save();

      if (completedIndex % 2 === 0) {
        const overallRating = completedIndex % 8 === 0 ? 2 : 4 + (completedIndex % 3 === 0 ? 1 : 0);
        const reviewDate = new Date(`${slot.date}T22:00:00Z`);
        const hasOwnerReply = completedIndex % 4 === 0;
        await Review.create({
          playerId: player._id,
          playerName: player.name,
          playerPhoto: player.avatar?.url ?? '',
          bookingId: booking._id,
          venueId: venue._id,
          matchType: completedIndex % 2 === 0 ? '5v5 Friendly Match' : '7v7 Tournament Match',
          matchDate: slot.date,
          isVerifiedBooking: true,
          authenticityRating: overallRating,
          visibilityRating: overallRating,
          hygieneRating: overallRating >= 4 ? 4 : 3,
          facilityRating: overallRating,
          serviceRating: overallRating >= 4 ? 5 : 3,
          overallRating,
          comment: sampleComments[completedIndex % sampleComments.length],
          highlightPhotos: completedIndex % 3 === 0 ? ['https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&q=80&w=800'] : [],
          ownerResponse: hasOwnerReply
            ? {
                comment:
                  overallRating <= 2
                    ? 'Thank you for the honest feedback — we have addressed the lighting/maintenance issue and would love to have you back.'
                    : 'Thanks so much for the kind words! Looking forward to hosting your next match.',
                respondedAt: new Date(reviewDate.getTime() + 2 * 86400000),
              }
            : undefined,
          createdAt: reviewDate,
          updatedAt: reviewDate,
        });
      }
    }
  }

  // B. Seed Upcoming Confirmed Bookings across next 7 days (+1 to +7)
  const tomorrowStr = new Date(today.getTime() + 86400000).toISOString().split('T')[0];
  const upcomingSlots = createdSlots.filter(s => s.date >= tomorrowStr && s.startTime >= '18:00' && !s.bookingId).slice(0, 8);
  for (let i = 0; i < upcomingSlots.length; i++) {
    const slot = upcomingSlots[i];
    const player = players[i % players.length];
    const venue = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.venue || venue1;
    const pitch = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.pitch || pitch1A;

    const bookingCreatedDate = new Date(today.getTime() - (i % 3) * 86400000);
    const bRef = `BK-2026-00${bookingCounter++}`;
    const booking = await Booking.create({
      bookingRef: bRef,
      playerId: player._id,
      venueId: venue._id,
      pitchId: pitch._id,
      slotId: slot._id,
      venueName: venue.name,
      venueAddress: venue.address,
      pitchName: pitch.name,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      totalAmount: slot.price,
      platformFee: Math.round(slot.price * 0.15),
      taxesFees: 0,
      ownerPayout: Math.round(slot.price * 0.85),
      status: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: 'bkash',
      paymentRef: `BKASH-TRX-${990000 + i}`,
      hasReview: false,
      isManual: false,
      createdAt: bookingCreatedDate,
      updatedAt: bookingCreatedDate,
    });

    slot.status = 'booked';
    slot.bookingId = booking._id;
    await slot.save();
  }

  // C. Seed Pending Payment Bookings for today
  const pendingSlots = createdSlots.filter(s => s.date === todayStr && s.startTime >= '15:00' && !s.bookingId).slice(0, 4);
  for (let i = 0; i < pendingSlots.length; i++) {
    const slot = pendingSlots[i];
    const player = players[(i + 2) % players.length];
    const venue = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.venue || venue1;
    const pitch = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.pitch || pitch1A;

    const bRef = `BK-2026-00${bookingCounter++}`;
    const booking = await Booking.create({
      bookingRef: bRef,
      playerId: player._id,
      venueId: venue._id,
      pitchId: pitch._id,
      slotId: slot._id,
      venueName: venue.name,
      venueAddress: venue.address,
      pitchName: pitch.name,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      totalAmount: slot.price,
      platformFee: Math.round(slot.price * 0.15),
      taxesFees: 0,
      ownerPayout: Math.round(slot.price * 0.85),
      status: 'pending_payment',
      paymentStatus: 'unpaid',
      paymentMethod: 'nagad',
      paymentExpiry: new Date(Date.now() + 15 * 60 * 1000),
      hasReview: false,
      isManual: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    slot.status = 'reserved';
    slot.reservedUntil = new Date(Date.now() + 15 * 60 * 1000);
    slot.reservedBy = player._id;
    await slot.save();
  }

  // D. Seed Cancelled Bookings across past dates
  const cancelledSlots = createdSlots.filter(s => s.date < todayStr && !s.bookingId).slice(0, 6);
  const cancelReasons = [
    'Heavy Monsoon Rain / Waterlogging on ground',
    'Player team schedule conflict',
    'Emergency turf maintenance work',
    'Personal player emergency',
  ];
  for (let i = 0; i < cancelledSlots.length; i++) {
    const slot = cancelledSlots[i];
    const player = players[i % players.length];
    const venue = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.venue || venue1;
    const pitch = pitchList.find(p => p.pitch._id.equals(slot.pitchId))?.pitch || pitch1A;

    const bookingDate = new Date(`${slot.date}T${slot.startTime}:00Z`);
    const bRef = `BK-2026-00${bookingCounter++}`;
    await Booking.create({
      bookingRef: bRef,
      playerId: player._id,
      venueId: venue._id,
      pitchId: pitch._id,
      slotId: slot._id,
      venueName: venue.name,
      venueAddress: venue.address,
      pitchName: pitch.name,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      totalAmount: slot.price,
      platformFee: Math.round(slot.price * 0.15),
      taxesFees: 0,
      ownerPayout: Math.round(slot.price * 0.85),
      status: 'cancelled',
      paymentStatus: 'refunded',
      paymentMethod: 'bkash',
      paymentRef: `BKASH-REFUND-${77000 + i}`,
      cancelledBy: i % 2 === 0 ? 'player' : 'owner',
      cancelReason: cancelReasons[i % cancelReasons.length],
      hasReview: false,
      isManual: false,
      createdAt: bookingDate,
      updatedAt: bookingDate,
    });

    slot.status = 'available';
    await slot.save();
  }

  // E. Synchronize Venue Aggregates with Seeded Data
  console.log('📊 Synchronizing venue aggregate stats...');
  const allVenuesList = [venue1, venue2, venue3, venue4, venue5, venue6];
  for (const v of allVenuesList) {
    const venueBookings = await Booking.find({ venueId: v._id, status: { $in: ['confirmed', 'completed'] } });
    const totalRev = venueBookings.reduce((sum, b) => sum + b.ownerPayout, 0);
    const totalVenueSlots = await Slot.countDocuments({ venueId: v._id });
    const bookedVenueSlots = await Slot.countDocuments({ venueId: v._id, status: 'booked' });
    const occupancy = totalVenueSlots > 0 ? parseFloat(((bookedVenueSlots / totalVenueSlots) * 100).toFixed(1)) : 0;
    const venueReviews = await Review.find({ venueId: v._id });
    const revCount = venueReviews.length;
    const avgR = revCount > 0 ? parseFloat((venueReviews.reduce((sum, r) => sum + r.overallRating, 0) / revCount).toFixed(1)) : 4.5;

    await Venue.findByIdAndUpdate(v._id, {
      totalRevenue: totalRev,
      occupancyRate: occupancy,
      totalReviews: revCount,
      avgRating: avgR,
    });
  }


  // 8. Owner Applications (Approved, Pending, Rejected, Modifications Requested)
  console.log('📋 Seeding owner applications across 4 statuses...');
  await OwnerApplication.create([
    {
      ownerId: owner1._id,
      ownerName: owner1.name,
      ownerPhone: owner1.phone!,
      nidName: 'Mahbubur Rahman',
      nidNumber: '1984269102941',
      nidFrontPhoto: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&q=80&w=400',
      nidBackPhoto: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&q=80&w=400',
      groundName: 'Bashundhara Elite Turf',
      turfType: 'Artificial Grass',
      dimensions: '100ft x 60ft',
      address: 'Block I, Bashundhara R/A, Dhaka',
      status: 'approved',
      reviewedBy: admin._id,
      reviewedAt: new Date(Date.now() - 60 * 86400000),
      createdVenueId: venue1._id,
      businessName: 'Elite Sports BD Ltd',
      tradeLicenseNumber: 'TRAD/DNCC/019283/2025',
      taxIdNumber: 'TIN-9810294810',
    },
    {
      ownerId: applicantUser._id,
      ownerName: applicantUser.name,
      ownerPhone: applicantUser.phone!,
      nidName: 'Jahidul Alam',
      nidNumber: '1991204918239',
      nidFrontPhoto: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&q=80&w=400',
      nidBackPhoto: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&q=80&w=400',
      groundName: 'Mirpur Green Arena',
      turfType: 'Synthetic AstroTurf',
      dimensions: '90ft x 55ft',
      address: 'Section 2, Mirpur, Dhaka',
      addressDetails: { street: 'Road 4', area: 'Mirpur', city: 'Dhaka', landmark: 'Near Sher-e-Bangla Stadium' },
      location: { type: 'Point', coordinates: [90.3654, 23.8063] },
      status: 'pending',
      submittedAt: new Date(Date.now() - 2 * 86400000),
      businessName: 'Green Arena Sports',
      tradeLicenseNumber: 'TRAD/DSCC/094812/2026',
    },
    {
      ownerId: applicant2User._id,
      ownerName: applicant2User.name,
      ownerPhone: applicant2User.phone!,
      nidName: 'Mehedi Hasan',
      nidNumber: '1988501928410',
      nidFrontPhoto: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&q=80&w=400',
      nidBackPhoto: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&q=80&w=400',
      groundName: 'Old Dhaka Turf Station',
      turfType: 'Futsal Hardcourt',
      dimensions: '80ft x 50ft',
      address: 'Lalbagh, Dhaka',
      status: 'modifications_requested',
      adminNote: 'Please re-upload a clearer high-resolution photo of Trade License certificate.',
      reviewedBy: admin._id,
      reviewedAt: new Date(Date.now() - 1 * 86400000),
    },
  ]);

  // 9. Pricing Change Requests
  console.log('📈 Seeding pricing change requests...');
  await PricingChangeRequest.create([
    {
      ownerId: owner1._id,
      venueId: venue1._id,
      currentDayRate: 1500,
      currentNightRate: 2000,
      requestedDayRate: 1800,
      requestedNightRate: 2400,
      reason: 'Installed high-intensity LED stadium floodlights and upgraded rubber granule padding.',
      status: 'pending',
    },
    {
      ownerId: owner3._id,
      venueId: venue4._id,
      currentDayRate: 2000,
      currentNightRate: 2800,
      requestedDayRate: 2200,
      requestedNightRate: 3000,
      reason: 'Peak weekend demand adjustment and rooftop VIP lounge maintenance.',
      status: 'approved',
      reviewedBy: admin._id,
      reviewedAt: new Date(Date.now() - 5 * 86400000),
    },
  ]);

  // 10. Friendships
  console.log('🤝 Seeding friendships network...');
  await Friendship.create([
    { participants: [player1._id, player2._id], requestedBy: player1._id, status: 'accepted' },
    { participants: [player1._id, player4._id], requestedBy: player4._id, status: 'accepted' },
    { participants: [player1._id, player3._id], requestedBy: player3._id, status: 'pending' },
    { participants: [player2._id, player5._id], requestedBy: player2._id, status: 'accepted' },
    { participants: [player4._id, player5._id], requestedBy: player4._id, status: 'pending' },
  ]);

  // 11. Notifications Inbox
  console.log('🔔 Seeding notifications...');
  await Notification.create([
    {
      userId: player1._id,
      type: 'booking_confirmed',
      title: 'Booking Confirmed!',
      body: `Your upcoming booking at Bashundhara Pitch B on ${tomorrowStr} at 19:00 has been confirmed.`,
      isRead: false,
      refType: 'booking',
    },
    {
      userId: player1._id,
      type: 'friend_request',
      title: 'New Friend Request',
      body: 'Naimul Islam sent you a friend request.',
      isRead: true,
    },
    {
      userId: owner1._id,
      type: 'booking_confirmed',
      title: 'New Booking Received',
      body: `Arafat Rahman booked Bashundhara Pitch B for ${tomorrowStr} at 19:00.`,
      isRead: false,
      refType: 'booking',
    },
    {
      userId: admin._id,
      type: 'owner_approved',
      title: 'Ground Owner Application Pending',
      body: 'Jahidul Alam submitted a ground application for Mirpur Green Arena.',
      isRead: false,
    },
  ]);

  // ── StaffAssignment seeding ──────────────────────────────────────────────────
  console.log('👷 Seeding StaffAssignment records...');
  // Fetch seeded venues to create assignments
  const allVenues = await Venue.find({}).select('_id ownerId').lean();
  const owner1Venues = allVenues.filter(v => v.ownerId.toString() === owner1._id.toString());
  const owner2Venues = allVenues.filter(v => v.ownerId.toString() === owner2._id.toString());
  const owner3Venues = allVenues.filter(v => v.ownerId.toString() === owner3._id.toString());

  const staffAssignmentsData: any[] = [];

  // staffManager1 → owner1 venues (manage_profile, manage_pitches, view_financials, manage_reviews)
  for (const venue of owner1Venues) {
    staffAssignmentsData.push({
      staffId: staffManager1._id,
      venueId: venue._id,
      invitedBy: owner1._id,
      permissions: ['manage_profile', 'manage_pitches', 'view_financials', 'manage_reviews'],
      status: 'active',
      joinedAt: new Date(),
    });
  }

  // staffOps1 → owner1 venues (manage_pitches, request_pricing)
  for (const venue of owner1Venues) {
    staffAssignmentsData.push({
      staffId: staffOps1._id,
      venueId: venue._id,
      invitedBy: owner1._id,
      permissions: ['manage_pitches', 'request_pricing'],
      status: 'active',
      joinedAt: new Date(),
    });
  }

  // staffManager2 → owner2 venues (full permissions)
  for (const venue of owner2Venues) {
    staffAssignmentsData.push({
      staffId: staffManager2._id,
      venueId: venue._id,
      invitedBy: owner2._id,
      permissions: ['manage_profile', 'manage_pitches', 'view_financials', 'request_pricing', 'manage_reviews'],
      status: 'active',
      joinedAt: new Date(),
    });
  }

  // staffCashier3 → owner3 venues (manage_pitches only). Second venue seeded as
  // suspended so the Team tab's activate/suspend toggle has a real example to show.
  owner3Venues.forEach((venue, i) => {
    staffAssignmentsData.push({
      staffId: staffCashier3._id,
      venueId: venue._id,
      invitedBy: owner3._id,
      permissions: ['manage_pitches'],
      status: i === 0 ? 'active' : 'suspended',
      joinedAt: new Date(),
    });
  });

  if (staffAssignmentsData.length > 0) {
    await StaffAssignment.insertMany(staffAssignmentsData);
    console.log(`  ✅ ${staffAssignmentsData.length} StaffAssignment records created`);
  }

  // ── Device seeding ────────────────────────────────────────────────────────────
  console.log('📱 Seeding Device records...');
  const deviceRecords = [
    {
      userId: owner1._id,
      deviceId: 'seed-device-owner1-mobile',
      platform: 'android',
      pushToken: 'seed-push-token-owner1-mobile',
      appVersion: '1.2.0',
      lastSeen: new Date(),
    },
    {
      userId: owner1._id,
      deviceId: 'seed-device-owner1-web',
      platform: 'web',
      appVersion: '1.2.0',
      lastSeen: new Date(Date.now() - 3 * 3600000),
    },
    {
      userId: owner2._id,
      deviceId: 'seed-device-owner2',
      platform: 'ios',
      pushToken: 'seed-push-token-owner2',
      appVersion: '1.2.0',
      lastSeen: new Date(),
    },
    {
      userId: owner3._id,
      deviceId: 'seed-device-owner3-web',
      platform: 'web',
      appVersion: '1.2.0',
      lastSeen: new Date(Date.now() - 86400000),
    },
    {
      userId: staffManager1._id,
      deviceId: 'seed-device-staff-manager1',
      platform: 'android',
      pushToken: 'seed-push-token-staff-manager1',
      appVersion: '1.2.0',
      lastSeen: new Date(Date.now() - 2 * 86400000),
    },
  ];
  await Device.insertMany(deviceRecords);
  console.log(`  ✅ ${deviceRecords.length} Device records created`);

  // ── PointHistory seeding ──────────────────────────────────────────────────────
  console.log('🎯 Seeding PointHistory records...');
  await PointHistory.insertMany([
    {
      userId: player1._id,
      amount: 50,
      type: 'referral_reward',
      description: 'Referral reward: your referral completed their first booking',
      createdBy: admin._id,
    },
    {
      userId: player1._id,
      amount: 100,
      type: 'booking_reward',
      description: 'Booking reward for confirmed booking',
      createdBy: player1._id,
    },
    {
      userId: player2._id,
      amount: 50,
      type: 'referral_reward',
      description: 'Referral reward for successful referral',
      createdBy: admin._id,
    },
  ]);
  console.log('  ✅ 3 PointHistory records created');

  console.log(`
🎉 Expanded Demo Data Seeding Completed Successfully!

Credentials Reference Summary:
------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
| Role     | Email                      | Phone       | Firebase UID         | Notes                                                         |
------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
| Admin    | admin@example.com          | 01700000001 | mock-uid-admin-01    | Superadmin access                                             |
| Owner 1  | owner@example.com          | 01700000002 | mock-uid-owner-01    | Owns Bashundhara Elite Turf & Dhanmondi Arena                |
| Owner 2  | owner2@example.com         | 01700000004 | mock-uid-owner-02    | Owns Uttara Turf Station                                     |
| Owner 3  | owner3@example.com         | 01700000015 | mock-uid-owner-03    | Owns Gulshan Sky Turf & Mirpur Football Arena                |
| Owner 4  | owner4@example.com         | 01800000001 | mock-uid-owner-04    | Owns Chattogram Port Arena                                   |
| Staff 1  | staff_manager@example.com  | 01700000010 | mock-uid-staff-01    | Manager under Owner 1 (profile, pitches, financials)         |
| Staff 2  | staff_ops@example.com      | 01700000011 | mock-uid-staff-02    | Ops staff under Owner 1 (pitches, pricing requests)          |
| Staff 3  | staff_manager2@example.com | 01700000012 | mock-uid-staff-03    | Uttara Manager under Owner 2                                  |
| Staff 4  | staff_cashier@example.com  | 01700000013 | mock-uid-staff-04    | Gulshan Desk Cashier under Owner 3                           |
| Player 1 | player@example.com         | 01700000003 | mock-uid-player-01   | Has confirmed bookings, reviews, 240 loyalty points          |
| Player 2 | player2@example.com        | 01700000005 | mock-uid-player-02   | Friend of Player 1 with past bookings                         |
| Player 4 | player4@example.com        | 01700000007 | mock-uid-player-04   | Gulshan-based active player with favorites                    |
| Player 6 | player6@example.com        | 01800000002 | mock-uid-player-06   | Chattogram-based player                                       |
| Applicant| applicant@example.com      | 01700000009 | mock-uid-applicant-01| Has pending Owner Application for Mirpur Green Arena           |
------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
`);

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch(err => {
  console.error('❌ Seeding failed:', err);
  process.exit(1);
});
