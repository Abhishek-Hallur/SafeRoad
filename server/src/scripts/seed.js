import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Bus } from '../models/Bus.js';
import { Incident } from '../models/Incident.js';
import { Notification } from '../models/Notification.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { Route } from '../models/Route.js';
import { Student } from '../models/Student.js';
import { SystemSetting } from '../models/SystemSetting.js';
import { Trip } from '../models/Trip.js';
import { User } from '../models/User.js';

export async function runSeed({ silent = false } = {}) {
  if (!env.isTest || !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Sample data reset is blocked outside the Firestore Emulator test environment.');
  }
  const log = (...args) => {
    if (!silent) logger.info(...args);
  };

  await Promise.all([
    User.deleteMany({}),
    RefreshToken.deleteMany({}),
    Route.deleteMany({}),
    Bus.deleteMany({}),
    Student.deleteMany({}),
    Trip.deleteMany({}),
    Incident.deleteMany({}),
    Notification.deleteMany({}),
    SystemSetting.deleteMany({})
  ]);

  const [admin, manager, driver1, driver2, driver3, parent1, parent2, parent3] =
    await User.insertMany([
      {
        name: 'Aditi Kulkarni',
        email: 'admin@saferoad.edu',
        role: 'admin',
        phone: '+91 9876543100'
      },
      {
        name: 'Suresh Joshi',
        email: 'manager@saferoad.edu',
        role: 'manager',
        phone: '+91 9876543101'
      },
      {
        name: 'Rohan Patil',
        email: 'marcus.driver@saferoad.edu',
        role: 'driver',
        phone: '+91 9876543111',
        driverMeta: { licenseNumber: 'MH14-2016-0088412', licenseExpiry: new Date('2028-09-30') }
      },
      {
        name: 'Neha Shah',
        email: 'elena.driver@saferoad.edu',
        role: 'driver',
        phone: '+91 9876543112',
        driverMeta: { licenseNumber: 'MH12-2017-0077319', licenseExpiry: new Date('2027-11-15') }
      },
      {
        name: 'Amit Deshmukh',
        email: 'david.driver@saferoad.edu',
        role: 'driver',
        phone: '+91 9876543113',
        driverMeta: { licenseNumber: 'MH12-2018-0064209', licenseExpiry: new Date('2028-04-20') }
      },
      {
        name: 'Kavita Patil',
        email: 'claire.parent@saferoad.edu',
        role: 'parent',
        phone: '+91 9876543210'
      },
      {
        name: 'Imran Shaikh',
        email: 'omar.parent@saferoad.edu',
        role: 'parent',
        phone: '+91 9876543211'
      },
      {
        name: 'Asha Deshmukh',
        email: 'priya.parent@saferoad.edu',
        role: 'parent',
        phone: '+91 9876543212'
      }
    ]);

  const [routeNorth, routeEast, routeWest] = await Route.insertMany([
    {
      name: 'Northridge Morning Loop',
      code: 'RT-NORTH-01',
      description: 'Serves Aundh, Baner, and the Pune school campus.',
      direction: 'morning_pickup',
      estimatedDurationMinutes: 35,
      isActive: true,
      stops: [
        { name: 'Aundh ITI Road Stop', address: 'ITI Road, Aundh, Pune, Maharashtra 411007', lat: 18.5520, lng: 73.8245, order: 1, scheduledOffsetMinutes: 0, stopType: 'pickup' },
        { name: 'Baner Phata Stop', address: 'Baner Road, Baner, Pune, Maharashtra 411045', lat: 18.5601, lng: 73.8782, order: 2, scheduledOffsetMinutes: 10, stopType: 'pickup' },
        { name: 'Deccan Gymkhana Stop', address: 'Fergusson College Road, Pune, Maharashtra 411004', lat: 18.5343, lng: 73.8497, order: 3, scheduledOffsetMinutes: 20, stopType: 'pickup' },
        { name: 'SafeRoad School Campus', address: 'Shivajinagar, Pune, Maharashtra 411005', lat: 18.5204, lng: 73.8567, order: 4, scheduledOffsetMinutes: 35, stopType: 'dropoff' }
      ]
    },
    {
      name: 'Eastbay Bridge Express',
      code: 'RT-EAST-02',
      description: 'Koregaon Park and Camp corridor to the Pune school campus.',
      direction: 'morning_pickup',
      estimatedDurationMinutes: 28,
      isActive: true,
      stops: [
        { name: 'Koregaon Park Stop', address: 'North Main Road, Koregaon Park, Pune, Maharashtra 411001', lat: 18.5312, lng: 73.8765, order: 1, scheduledOffsetMinutes: 0, stopType: 'pickup' },
        { name: 'Camp MG Road Stop', address: 'Mahatma Gandhi Road, Camp, Pune, Maharashtra 411001', lat: 18.5231, lng: 73.8702, order: 2, scheduledOffsetMinutes: 9, stopType: 'pickup' },
        { name: 'Swargate Stop', address: 'Shankar Sheth Road, Swargate, Pune, Maharashtra 411037', lat: 18.5165, lng: 73.8618, order: 3, scheduledOffsetMinutes: 18, stopType: 'pickup' },
        { name: 'SafeRoad School Campus', address: 'Shivajinagar, Pune, Maharashtra 411005', lat: 18.5204, lng: 73.8567, order: 4, scheduledOffsetMinutes: 28, stopType: 'dropoff' }
      ]
    },
    {
      name: 'Sunset & Park Afternoon',
      code: 'RT-WEST-03',
      description: 'Afternoon drop-off serving Golden Gate Park and Inner Sunset.',
      direction: 'afternoon_dropoff',
      estimatedDurationMinutes: 40,
      isActive: true,
      stops: [
        { name: 'SafeRoad School Campus', address: 'Shivajinagar, Pune, Maharashtra 411005', lat: 18.5204, lng: 73.8567, order: 1, scheduledOffsetMinutes: 0, stopType: 'pickup' },
        { name: 'Deccan Corner Stop', address: 'JM Road, Shivajinagar, Pune, Maharashtra 411005', lat: 18.5075, lng: 73.8580, order: 2, scheduledOffsetMinutes: 12, stopType: 'dropoff' },
        { name: 'Kothrud Depot Stop', address: 'Paud Road, Kothrud, Pune, Maharashtra 411038', lat: 18.4971, lng: 73.8517, order: 3, scheduledOffsetMinutes: 24, stopType: 'dropoff' },
        { name: 'Warje Malwadi Stop', address: 'Warje, Pune, Maharashtra 411058', lat: 18.4900, lng: 73.8447, order: 4, scheduledOffsetMinutes: 40, stopType: 'dropoff' }
      ]
    }
  ]);

  const [bus1, bus2, bus3] = await Bus.insertMany([
    {
      busNumber: 'SR-101',
      plateNumber: 'MH12AB0101',
      capacity: 42,
      status: 'active',
      driverId: driver1._id,
      assignedRouteId: routeNorth._id,
      currentLocation: {
        lat: 18.5450,
        lng: 73.8310,
        speedKmh: 29,
        heading: 112,
        updatedAt: new Date()
      }
    },
    {
      busNumber: 'SR-102',
      plateNumber: 'MH12AB0102',
      capacity: 36,
      status: 'active',
      driverId: driver2._id,
      assignedRouteId: routeEast._id,
      currentLocation: {
        lat: 18.5231,
        lng: 73.8702,
        speedKmh: 14,
        heading: 235,
        updatedAt: new Date()
      }
    },
    {
      busNumber: 'SR-103',
      plateNumber: 'MH12AB0103',
      capacity: 48,
      status: 'active',
      driverId: driver3._id,
      assignedRouteId: routeWest._id,
      currentLocation: {
        lat: 18.5204,
        lng: 73.8567,
        speedKmh: 0,
        heading: 0,
        updatedAt: new Date()
      }
    }
  ]);

  const [maya, leo, sami, ananya] = await Student.insertMany([
    {
      fullName: 'Aarohi Patil',
      studentCode: 'STU-1001',
      guardianMobile: '+91 98765 43210',
      grade: 'Grade 4',
      parentId: parent1._id,
      routeId: routeNorth._id,
      pickupStopId: routeNorth.stops[1]._id,
      dropoffStopId: routeNorth.stops[3]._id,
      emergencyContact: { name: 'Kavita Patil', phone: '+91 9876543210', relation: 'Mother' }
    },
    {
      fullName: 'Vihaan Patil',
      studentCode: 'STU-1002',
      guardianMobile: '+91 98765 43210',
      grade: 'Grade 2',
      parentId: parent1._id,
      routeId: routeNorth._id,
      pickupStopId: routeNorth.stops[2]._id,
      dropoffStopId: routeNorth.stops[3]._id,
      emergencyContact: { name: 'Kavita Patil', phone: '+91 9876543210', relation: 'Mother' }
    },
    {
      fullName: 'Sameer Shaikh',
      studentCode: 'STU-1003',
      guardianMobile: '+91 98765 43211',
      grade: 'Grade 6',
      parentId: parent2._id,
      routeId: routeEast._id,
      pickupStopId: routeEast.stops[1]._id,
      dropoffStopId: routeEast.stops[3]._id,
      emergencyContact: { name: 'Imran Shaikh', phone: '+91 9876543211', relation: 'Father' }
    },
    {
      fullName: 'Ananya Deshmukh',
      studentCode: 'STU-1004',
      guardianMobile: '+91 98765 43212',
      grade: 'Grade 5',
      parentId: parent3._id,
      routeId: routeWest._id,
      pickupStopId: routeWest.stops[0]._id,
      dropoffStopId: routeWest.stops[2]._id,
      emergencyContact: { name: 'Asha Deshmukh', phone: '+91 9876543212', relation: 'Mother' }
    }
  ]);

  const [trip1, trip2] = await Trip.insertMany([
    {
      busId: bus1._id,
      routeId: routeNorth._id,
      driverId: driver1._id,
      status: 'in_progress',
      scheduledStartAt: new Date(Date.now() - 15 * 60 * 1000),
      startedAt: new Date(Date.now() - 14 * 60 * 1000),
      currentStopOrder: 1,
      currentLocation: { lat: 18.5450, lng: 73.8310, speedKmh: 29, updatedAt: new Date() },
      studentCheckins: [
        { studentId: maya._id, stopId: routeNorth.stops[1]._id, status: 'pending', updatedAt: new Date() },
        { studentId: leo._id, stopId: routeNorth.stops[2]._id, status: 'pending', updatedAt: new Date() }
      ]
    },
    {
      busId: bus2._id,
      routeId: routeEast._id,
      driverId: driver2._id,
      status: 'delayed',
      scheduledStartAt: new Date(Date.now() - 25 * 60 * 1000),
      startedAt: new Date(Date.now() - 24 * 60 * 1000),
      delayMinutes: 8,
      delayReason: 'Road construction lane closure near MG Road, Camp',
      currentStopOrder: 2,
      currentLocation: { lat: 18.5231, lng: 73.8702, speedKmh: 14, updatedAt: new Date() },
      studentCheckins: [
        { studentId: sami._id, stopId: routeEast.stops[1]._id, status: 'picked_up', updatedAt: new Date(), updatedBy: driver2._id }
      ]
    },
    {
      busId: bus3._id,
      routeId: routeWest._id,
      driverId: driver3._id,
      status: 'completed',
      scheduledStartAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
      startedAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
      endedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      currentStopOrder: 4,
      currentLocation: { lat: 18.4900, lng: 73.8447, speedKmh: 0, updatedAt: new Date() },
      studentCheckins: [
        { studentId: ananya._id, stopId: routeWest.stops[2]._id, status: 'dropped_off', updatedAt: new Date(), updatedBy: driver3._id }
      ]
    }
  ]);

  const [incident1] = await Incident.insertMany([
    {
      title: 'Camp roadwork causing 8-minute delay',
      description: 'Utility work has reduced the Camp corridor to a single lane. Bus SR-102 is following the signed diversion.',
      severity: 'medium',
      category: 'traffic',
      status: 'investigating',
      reportedBy: driver2._id,
      busId: bus2._id,
      tripId: trip2._id,
      locationLabel: 'Mahatma Gandhi Road, Camp, Pune, Maharashtra 411001'
    },
    {
      title: 'Routine rear-door sensor check completed',
      description: 'Driver noticed intermittent chime on SR-101 rear emergency exit; workshop inspected and cleared.',
      severity: 'low',
      category: 'mechanical',
      status: 'resolved',
      reportedBy: driver1._id,
      busId: bus1._id,
      locationLabel: 'Shivajinagar Bus Depot, Pune, Maharashtra 411005',
      resolvedBy: manager._id,
      resolvedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      resolutionNotes: 'Sensor contact cleaned and tested across 10 cycles.'
    }
  ]);

  await Notification.insertMany([
    {
      recipientId: parent1._id,
      type: 'trip_started',
      title: 'Bus SR-101 departed on Northridge Morning Loop',
      message: 'Driver Rohan Patil has started the morning pickup route. Track live ETA on your dashboard.',
      relatedTripId: trip1._id,
      relatedBusId: bus1._id
    },
    {
      recipientId: parent2._id,
      type: 'trip_delayed',
      title: 'Delay alert: Eastbay Bridge Express (+8m)',
      message: 'Bus SR-102 is delayed 8 minutes due to roadwork near Camp.',
      relatedTripId: trip2._id,
      relatedBusId: bus2._id
    },
    {
      recipientId: parent2._id,
      type: 'student_pickup',
      title: 'Sameer Shaikh boarded Bus SR-102',
      message: 'Sameer Shaikh checked in at Camp MG Road Stop.',
      relatedTripId: trip2._id,
      relatedBusId: bus2._id
    },
    {
      recipientId: manager._id,
      type: 'incident_alert',
      title: '[MEDIUM] Camp roadwork causing 8-minute delay',
      message: 'Reported by Neha Shah on Bus SR-102.',
      relatedBusId: bus2._id,
      relatedTripId: trip2._id,
      relatedIncidentId: incident1._id
    },
    {
      recipientId: admin._id,
      type: 'system',
      title: 'SafeRoad platform ready',
      message: 'All 3 fleet routes and 4 enrolled students are active for today.',
      isRead: true,
      readAt: new Date()
    }
  ]);

  await SystemSetting.create({
    key: 'platform',
    schoolName: 'Test school',
    supportEmail: '',
    supportPhone: '',
    delayAlertThresholdMinutes: 5,
    updatedBy: admin._id
  });

  log('Test records loaded into the isolated test database');
}
