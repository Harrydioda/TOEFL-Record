import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/12.17.0/firebase-auth.js";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where
} from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAljj02X7Yck_qMZJ77oPixShQz9S0yLuM",
  authDomain: "toefl-harry.firebaseapp.com",
  databaseURL: "https://toefl-harry-default-rtdb.firebaseio.com",
  projectId: "toefl-harry",
  storageBucket: "toefl-harry.firebasestorage.app",
  messagingSenderId: "441764998718",
  appId: "1:441764998718:web:0f6c1b11c5ab989df8eb6f",
  measurementId: "G-1B86K5L677"
};

const firebaseApp = initializeApp(firebaseConfig);
const firebaseAuth = getAuth(firebaseApp);
const firestore = getFirestore(firebaseApp);
const googleProvider = new GoogleAuthProvider();
const appBridge = window.toeflAppBridge;
const cloudStatus = document.getElementById("cloud-status");
const signInButton = document.getElementById("cloud-sign-in");
const signOutButton = document.getElementById("cloud-sign-out");
let activeUser = null;
let authGeneration = 0;

function setCloudStatus(message, state = "") {
  cloudStatus.textContent = message;
  cloudStatus.className = state;
}

function stateDocument(user) {
  return doc(firestore, "users", user.uid, "app", "state");
}

function publicProfileDocument(user) {
  return doc(firestore, "publicProfiles", user.uid);
}

function timestampMillis(value) {
  if (value && typeof value.toMillis === "function") return value.toMillis();
  return Number(value) || 0;
}

async function syncPublicProfile(snapshot) {
  if (!activeUser) return;
  const profileReference = publicProfileDocument(activeUser);
  if (!snapshot.progressPublic) {
    await deleteDoc(profileReference);
    return;
  }

  const progress = appBridge.getPublicProgress(snapshot);
  await setDoc(profileReference, {
    ownerId: activeUser.uid,
    displayName: activeUser.displayName || "TOEFL Learner",
    visible: true,
    ...progress,
    updatedAt: serverTimestamp()
  });
}

async function writeCloudState(snapshot) {
  if (!activeUser) return;
  setCloudStatus("Saving to Firebase...");
  try {
    await setDoc(stateDocument(activeUser), {
      state: snapshot,
      updatedAt: serverTimestamp()
    });

    try {
      await syncPublicProfile(snapshot);
    } catch (profileError) {
      console.error("Public progress sync failed", profileError);
      appBridge.notify("Private data saved, but progress sharing needs the updated Firestore rules.");
    }

    setCloudStatus(
      `Synced — ${activeUser.displayName || activeUser.email || "Google account"}`,
      "connected"
    );
  } catch (error) {
    console.error("Firebase save failed", error);
    setCloudStatus("Cloud unavailable — saved locally", "error");
    appBridge.notify("Firebase could not save. Your local copy is still safe.");
  }
}

async function publishPublicVocabulary(card) {
  if (!activeUser) throw new Error("Sign-in required");
  const reference = doc(collection(firestore, "publicVocabulary"));
  await setDoc(reference, {
    word: String(card.word || "").trim().slice(0, 120),
    meaning: String(card.meaning || "").trim().slice(0, 1000),
    example: String(card.example || "").trim().slice(0, 2000),
    ownerId: activeUser.uid,
    ownerName: (activeUser.displayName || "TOEFL Learner").slice(0, 100),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return reference.id;
}

async function removePublicVocabulary(cardId) {
  if (!activeUser) throw new Error("Sign-in required");
  await deleteDoc(doc(firestore, "publicVocabulary", cardId));
}

function startPublicListeners() {
  appBridge.setPublicVocabularyState("loading");
  appBridge.setPublicProfileState("loading");

  onSnapshot(
    query(
      collection(firestore, "publicVocabulary"),
      orderBy("createdAt", "desc"),
      limit(500)
    ),
    (snapshot) => {
      const cards = snapshot.docs.map((item) => {
        const value = item.data();
        return {
          id: item.id,
          word: String(value.word || ""),
          meaning: String(value.meaning || ""),
          example: String(value.example || ""),
          ownerId: String(value.ownerId || ""),
          ownerName: String(value.ownerName || "TOEFL Learner"),
          createdAt: timestampMillis(value.createdAt)
        };
      });
      appBridge.setPublicVocabulary(cards);
    },
    (error) => {
      console.error("Public vocabulary load failed", error);
      appBridge.setPublicVocabularyState("error");
    }
  );

  onSnapshot(
    query(
      collection(firestore, "publicProfiles"),
      where("visible", "==", true),
      limit(100)
    ),
    (snapshot) => {
      const profiles = snapshot.docs
        .map((item) => {
          const value = item.data();
          return {
            id: item.id,
            displayName: String(value.displayName || "TOEFL Learner"),
            readingAccuracy: value.readingAccuracy ?? null,
            listeningAccuracy: value.listeningAccuracy ?? null,
            speakingAverage: value.speakingAverage ?? null,
            writingAccuracy: value.writingAccuracy ?? null,
            writingAverage: value.writingAverage ?? null,
            focusMinutes: Number(value.focusMinutes) || 0,
            tasksCompleted: Number(value.tasksCompleted) || 0,
            vocabularyCount: Number(value.vocabularyCount) || 0,
            masteredCount: Number(value.masteredCount) || 0,
            updatedAt: timestampMillis(value.updatedAt)
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      appBridge.setPublicProfiles(profiles);
    },
    (error) => {
      console.error("Public profile load failed", error);
      appBridge.setPublicProfileState("error");
    }
  );
}

signInButton.addEventListener("click", async () => {
  if (location.protocol === "file:") {
    appBridge.notify("Google sign-in will work after the site is hosted.");
    return;
  }
  signInButton.disabled = true;
  setCloudStatus("Opening Google sign-in...");
  try {
    await signInWithPopup(firebaseAuth, googleProvider);
  } catch (error) {
    console.error("Firebase sign-in failed", error);
    const message = error?.code === "auth/unauthorized-domain"
      ? "Add this website domain to Firebase Authentication."
      : `Google sign-in was not completed${error?.code ? ` (${error.code})` : ""}.`;
    setCloudStatus("Sign-in unavailable — local mode", "error");
    appBridge.notify(message);
  } finally {
    signInButton.disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  appBridge.setCloudWriter(null);
  appBridge.setPublicVocabularyWriter(null);
  appBridge.setPublicVocabularyDeleter(null);
  await signOut(firebaseAuth);
  appBridge.notify("Signed out. This browser keeps a local copy.");
});

onAuthStateChanged(firebaseAuth, async (user) => {
  const generation = ++authGeneration;
  appBridge.setCloudWriter(null);
  activeUser = user;
  appBridge.setCloudUser(user
    ? { uid: user.uid, displayName: user.displayName || "TOEFL Learner" }
    : null);
  appBridge.setPublicVocabularyWriter(user ? publishPublicVocabulary : null);
  appBridge.setPublicVocabularyDeleter(user ? removePublicVocabulary : null);
  signInButton.hidden = Boolean(user);
  signOutButton.hidden = !user;

  if (!user) {
    setCloudStatus("Local data only");
    return;
  }

  setCloudStatus("Loading Firebase data...");
  try {
    const snapshot = await getDoc(stateDocument(user));
    if (generation !== authGeneration) return;
    if (snapshot.exists() && snapshot.data()?.state) {
      appBridge.replaceData(snapshot.data().state);
    } else {
      await writeCloudState(appBridge.getData());
    }
    if (generation !== authGeneration) return;
    appBridge.setCloudWriter(writeCloudState);
    await syncPublicProfile(appBridge.getData());
    setCloudStatus(
      `Synced — ${user.displayName || user.email || "Google account"}`,
      "connected"
    );
  } catch (error) {
    console.error("Firebase load failed", error);
    setCloudStatus("Cloud unavailable — saved locally", "error");
    appBridge.notify("Check Google sign-in and Firestore security rules.");
  }
});

startPublicListeners();
