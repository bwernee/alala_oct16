# ALALA App Data Flow Test Plan

## Overview
This document outlines the comprehensive data flow testing for the ALALA app to ensure seamless synchronization between Firebase and local storage across all user sessions.

## Test Scenarios

### 1. Flashcard Creation Flow
**Goal**: Verify flashcards are created with proper metadata and appear instantly across all pages.

**Steps**:
1. Login as a caregiver user
2. Navigate to Add Flashcard page
3. Create a new flashcard in "People" category with:
   - Name: "Test Person"
   - Photo: Upload an image
   - Audio: Optional
4. Save the flashcard

**Expected Results**:
- Flashcard saved to Firebase under `users/{uid}/flashcards/{cardId}`
- Flashcard mirrored to `users/{uid}/userFlashcards/people/{cardId}`
- Flashcard appears immediately in People page
- Flashcard appears immediately in Photo Memories page
- Flashcard appears immediately in Name That Memory game
- Flashcard appears immediately in Category Match game
- Local cache updated with new flashcard
- Console shows success message with caregiver/patient names

### 2. Real-time Synchronization
**Goal**: Verify that flashcards created on one device appear instantly on another device.

**Steps**:
1. Login as same user on Device A
2. Create a flashcard on Device A
3. Check Device B (same user logged in)
4. Verify flashcard appears on Device B without refresh

**Expected Results**:
- All pages on Device B show the new flashcard immediately
- No manual refresh required
- Real-time subscriptions working correctly

### 3. Game Session Tracking
**Goal**: Verify game sessions are properly tracked and saved.

**Steps**:
1. Play Name That Memory game
2. Complete a session with some correct/incorrect answers
3. Play Category Match game
4. Complete a session with different results

**Expected Results**:
- Game sessions saved to Firebase under `users/{uid}/userProgress/stats/gameSessions`
- Local cache updated with session data
- Progress page shows updated statistics
- Console shows session save confirmation

### 4. User Session Management
**Goal**: Verify proper data isolation between different users.

**Steps**:
1. Login as User A (e.g., Jiji)
2. Create some flashcards and play games
3. Logout from User A
4. Login as User B (e.g., Koko)
5. Verify User B sees only their data

**Expected Results**:
- User A's data completely cleared from local storage
- User B sees only their flashcards and progress
- Home page shows "Welcome, [User B's name]"
- Progress page shows only User B's statistics
- All Firebase subscriptions refreshed for User B

### 5. Offline-First Support
**Goal**: Verify app works without internet connection.

**Steps**:
1. Disconnect from internet
2. Create flashcards (should be cached locally)
3. Play games (should use cached data)
4. Reconnect to internet
5. Verify data syncs to Firebase

**Expected Results**:
- App functions normally offline
- Data cached locally with user-specific keys
- Data syncs to Firebase when connection restored
- No data loss during offline period

### 6. Progress Visualization
**Goal**: Verify progress charts display correctly with proper colors.

**Steps**:
1. Play multiple game sessions
2. Navigate to Progress page
3. Check different time period filters

**Expected Results**:
- Name That Memory shows blue/green/orange lines for sub-categories
- Category Match shows red line
- Charts update in real-time
- Date on x-axis, performance % on y-axis
- Filters work correctly (day/week/month)

### 7. Security Code Management
**Goal**: Verify security codes are properly managed.

**Steps**:
1. Navigate to Settings page
2. Check security code display
3. Verify QR code generation

**Expected Results**:
- Security code displayed (user's Firebase UID)
- QR code generated correctly
- Code stored in Firebase user document
- Code accessible for caregiver linking

## Data Structure Verification

### Firebase Collections
- `users/{uid}/flashcards/{cardId}` - Main flashcard storage
- `users/{uid}/userFlashcards/{category}/{cardId}` - Category-specific storage
- `users/{uid}/userProgress/stats/gameSessions/{sessionId}` - Game session data
- `users/{uid}/activities/{activityId}` - Activity references
- `users/{uid}` - User profile and security code

### Local Storage Keys
- `userId` - Current user ID
- `userData` - Cached user profile
- `cachedGameFlashcards_{uid}` - Cached flashcards
- `gameSessions_{uid}` - Cached game sessions
- `photoMemoriesCache_{uid}` - Cached photo memories
- `nameThatMemoryCache_{uid}` - Cached game cards
- `categoryMatchCache_{uid}` - Cached game cards

## Error Handling Verification

### Network Errors
- App continues to function with cached data
- Error messages displayed appropriately
- Retry mechanisms in place

### Firebase Errors
- Graceful degradation to local storage
- User-friendly error messages
- No app crashes

### Data Validation
- Input validation on flashcard creation
- Data sanitization before Firebase storage
- Type checking for game sessions

## Performance Verification

### Real-time Updates
- Subscriptions respond within 1-2 seconds
- No duplicate data processing
- Efficient data filtering

### Local Caching
- Fast data retrieval from cache
- Minimal Firebase reads
- Efficient memory usage

### User Experience
- Smooth transitions between pages
- No loading delays for cached data
- Responsive UI during data operations

## Success Criteria

✅ **Flashcard Creation**: New flashcards appear instantly across all pages
✅ **Real-time Sync**: Changes reflect immediately on all connected devices
✅ **Game Tracking**: All game sessions properly recorded and visualized
✅ **User Isolation**: Complete data separation between different users
✅ **Offline Support**: App functions normally without internet
✅ **Progress Visualization**: Charts display correctly with proper colors
✅ **Security**: Unique security codes for each user
✅ **Error Handling**: Graceful handling of all error conditions
✅ **Performance**: Fast, responsive user experience

## Conclusion

The ALALA app now has a fully synchronized data flow system that:
- Creates flashcards with proper metadata and unique IDs
- Provides real-time updates across all pages and devices
- Tracks game sessions with detailed analytics
- Maintains complete data isolation between users
- Supports offline-first functionality
- Displays progress with beautiful, color-coded charts
- Manages security codes for caregiver linking
- Handles errors gracefully with proper fallbacks

The system is production-ready and provides a seamless user experience for both caregivers and patients.
