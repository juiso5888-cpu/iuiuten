import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInAnonymously, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  getDoc, 
  setDoc, 
  collection, 
  query, 
  orderBy, 
  limit, 
  getDocs,
  onSnapshot 
} from 'firebase/firestore';

// Environment variable check
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "demo_api_key",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "demo_app.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "demo_app",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "demo_app.appspot.com",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "123456789",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:123456789:web:demo"
};

// Check if Firebase keys are real or placeholder
export const isFirebaseConfigured = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY && 
  import.meta.env.VITE_FIREBASE_API_KEY !== "your_api_key_here" &&
  import.meta.env.VITE_FIREBASE_API_KEY !== "demo_api_key"
);

let app = null;
let auth = null;
let db = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    console.log("🔥 Firebase successfully initialized!");
  } catch (err) {
    console.warn("Firebase init warning:", err);
  }
} else {
  console.log("ℹ️ Firebase environment variables not set. Running in Fallback Offline/Mock mode.");
}

// Google Login
export async function loginWithGoogle() {
  if (!isFirebaseConfigured || !auth) {
    throw new Error("Firebase가 아직 설정되지 않았습니다. .env 파일에 Firebase 키를 설정해주세요.");
  }
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

// Anonymous Login
export async function loginAnonymouslyUser() {
  if (!isFirebaseConfigured || !auth) {
    throw new Error("Firebase가 아직 설정되지 않았습니다. .env 파일에 Firebase 키를 설정해주세요.");
  }
  const result = await signInAnonymously(auth);
  return result.user;
}

// Logout
export async function logoutUser() {
  if (auth) {
    await signOut(auth);
  }
}

// Auth State Subscriber
export function subscribeAuthChange(callback) {
  if (!isFirebaseConfigured || !auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

// Save User Profile & Progress to Firestore
export async function saveUserDataToFirestore(uid, userData) {
  if (!isFirebaseConfigured || !db) return;
  try {
    const userRef = doc(db, 'users', uid);
    await setDoc(userRef, {
      ...userData,
      updatedAt: new Date().toISOString()
    }, { merge: true });

    // Also update global leaderboard collection for high-performance ranking queries
    const leaderRef = doc(db, 'leaderboard', uid);
    await setDoc(leaderRef, {
      name: userData.nickname || '마법사',
      gold: userData.gold || 0,
      clears: userData.clears || 0,
      bossTime: userData.bestBossTime !== undefined ? userData.bestBossTime : null,
      updatedAt: new Date().toISOString()
    }, { merge: true });

  } catch (err) {
    console.error("Error saving user data to Firestore:", err);
  }
}

// Fetch Single User Data
export async function getUserDataFromFirestore(uid) {
  if (!isFirebaseConfigured || !db) return null;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data();
    }
  } catch (err) {
    console.error("Error getting user data from Firestore:", err);
  }
  return null;
}

// Fetch Leaderboard Top 10 from Firestore
export async function fetchTop10Leaderboard(category) {
  if (!isFirebaseConfigured || !db) return null;

  try {
    const leadersRef = collection(db, 'leaderboard');
    let q;

    if (category === 'bossTime') {
      // Ascending (fastest time)
      q = query(leadersRef, orderBy('bossTime', 'asc'), limit(10));
    } else if (category === 'gold') {
      q = query(leadersRef, orderBy('gold', 'desc'), limit(10));
    } else if (category === 'clears') {
      q = query(leadersRef, orderBy('clears', 'desc'), limit(10));
    }

    const snap = await getDocs(q);
    const results = [];
    snap.forEach(docSnap => {
      const data = docSnap.data();
      // Filter out null bossTime if querying bossTime
      if (category === 'bossTime' && (data.bossTime === null || data.bossTime === undefined)) {
        return;
      }
      results.push(data);
    });

    return results;
  } catch (err) {
    console.error(`Error fetching leaderboard for ${category}:`, err);
    return null;
  }
}
