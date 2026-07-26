/**
 * Make 10: Wizard Quest - Main Application Entry (Vite + Firebase)
 */
import { 
  loginWithGoogle, 
  loginAnonymouslyUser, 
  logoutUser, 
  subscribeAuthChange,
  saveUserDataToFirestore,
  getUserDataFromFirestore,
  fetchTop10Leaderboard,
  isFirebaseConfigured
} from './firebase.js';

// Sound Synthesizer via Web Audio API
class SoundManager {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
  }

  playTone(freq, type = 'sine', duration = 0.15, gainVal = 0.1) {
    if (!this.enabled) return;
    this.init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    
    gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  playPop() {
    this.playTone(523.25, 'sine', 0.1, 0.15); // C5
    setTimeout(() => this.playTone(659.25, 'sine', 0.12, 0.15), 50); // E5
  }

  playCorrect() {
    this.playTone(523.25, 'triangle', 0.1, 0.12);
    setTimeout(() => this.playTone(659.25, 'triangle', 0.1, 0.12), 80);
    setTimeout(() => this.playTone(783.99, 'triangle', 0.18, 0.15), 160);
  }

  playWrong() {
    this.playTone(220, 'sawtooth', 0.2, 0.15);
    setTimeout(() => this.playTone(180, 'sawtooth', 0.25, 0.15), 100);
  }

  playBossHit() {
    this.playTone(150, 'square', 0.15, 0.2);
    setTimeout(() => this.playTone(300, 'sawtooth', 0.1, 0.15), 50);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, i) => {
      setTimeout(() => this.playTone(freq, 'triangle', 0.25, 0.15), i * 120);
    });
  }
}

const sounds = new SoundManager();

// Local & Cloud State Store
class GameStore {
  constructor() {
    this.STORAGE_KEY_USER = 'make10_user_profile_v2';
    this.STORAGE_KEY_HOF = 'make10_hall_of_fame_v2';

    this.currentUser = null; // Firebase user object if logged in
    this.user = this.loadUser();
    this.hallOfFame = this.loadHallOfFame();
  }

  loadUser() {
    const saved = localStorage.getItem(this.STORAGE_KEY_USER);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return {
      nickname: '초보마법사',
      gold: 50,
      clears: 0,
      bestBossTime: null
    };
  }

  saveUser() {
    localStorage.setItem(this.STORAGE_KEY_USER, JSON.stringify(this.user));
    this.syncUserToLeaderboard();
    
    // Sync to Firestore if Firebase is active
    if (this.currentUser) {
      saveUserDataToFirestore(this.currentUser.uid, this.user);
    }
  }

  loadHallOfFame() {
    const saved = localStorage.getItem(this.STORAGE_KEY_HOF);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }

    return [
      { name: '숫자연산왕', gold: 1200, clears: 45, bossTime: 8.92, date: '2026-07-24' },
      { name: '텐마스터', gold: 980, clears: 38, bossTime: 10.15, date: '2026-07-25' },
      { name: '알파고10', gold: 850, clears: 32, bossTime: 11.40, date: '2026-07-24' },
      { name: '빛의마법사', gold: 720, clears: 28, bossTime: 12.80, date: '2026-07-26' },
      { name: '스피드데몬', gold: 640, clears: 24, bossTime: 13.90, date: '2026-07-23' },
      { name: '수학신동', gold: 510, clears: 20, bossTime: 15.20, date: '2026-07-26' },
      { name: '파이리', gold: 430, clears: 16, bossTime: 16.75, date: '2026-07-22' },
      { name: '보스사냥꾼', gold: 380, clears: 14, bossTime: 18.10, date: '2026-07-25' },
      { name: '초코쿠키', gold: 290, clears: 11, bossTime: 21.05, date: '2026-07-21' },
      { name: '10크래프터', gold: 210, clears: 8, bossTime: 24.30, date: '2026-07-26' }
    ];
  }

  saveHallOfFame() {
    localStorage.setItem(this.STORAGE_KEY_HOF, JSON.stringify(this.hallOfFame));
  }

  syncUserToLeaderboard() {
    const today = new Date().toISOString().split('T')[0];
    const existingIndex = this.hallOfFame.findIndex(entry => entry.name === this.user.nickname);

    const userEntry = {
      name: this.user.nickname,
      gold: this.user.gold,
      clears: this.user.clears,
      bossTime: this.user.bestBossTime,
      date: today
    };

    if (existingIndex >= 0) {
      const current = this.hallOfFame[existingIndex];
      userEntry.gold = Math.max(current.gold, this.user.gold);
      userEntry.clears = Math.max(current.clears, this.user.clears);
      if (this.user.bestBossTime !== null) {
        userEntry.bossTime = current.bossTime !== null 
          ? Math.min(current.bossTime, this.user.bestBossTime) 
          : this.user.bestBossTime;
      } else {
        userEntry.bossTime = current.bossTime;
      }
      this.hallOfFame[existingIndex] = userEntry;
    } else {
      this.hallOfFame.push(userEntry);
    }

    this.saveHallOfFame();
  }

  addGold(amount) {
    this.user.gold += amount;
    this.saveUser();
  }

  incrementClears() {
    this.user.clears += 1;
    this.saveUser();
  }

  updateBossRecord(timeSec) {
    let isNewBest = false;
    if (this.user.bestBossTime === null || timeSec < this.user.bestBossTime) {
      this.user.bestBossTime = timeSec;
      isNewBest = true;
    }
    this.saveUser();
    return isNewBest;
  }
}

const store = new GameStore();

// Application Main Controller
class AppController {
  constructor() {
    this.currentView = 'home';
    this.gameTimer = null;
    this.bossTimer = null;
    this.bossStartTime = 0;
    this.currentRankingTab = 'bossTime';

    this.initElements();
    this.bindEvents();
    this.initAuth();
    this.renderHeader();
  }

  initElements() {
    this.views = {
      home: document.getElementById('view-home'),
      game: document.getElementById('view-game'),
      boss: document.getElementById('view-boss'),
      ranking: document.getElementById('view-ranking')
    };

    this.elNickname = document.getElementById('display-nickname');
    this.elGold = document.getElementById('display-gold');
    this.btnSound = document.getElementById('btn-sound-toggle');
    this.soundIcon = document.getElementById('sound-icon');

    // Modals
    this.modalLogin = document.getElementById('modal-login');
    this.modalProfile = document.getElementById('modal-profile');
    this.modalResult = document.getElementById('modal-result');
    this.modalBossResult = document.getElementById('modal-boss-result');
    
    this.inputNickname = document.getElementById('input-nickname');
    this.authErrorMsg = document.getElementById('auth-error-msg');

    // Auth UI
    this.btnOpenLogin = document.getElementById('btn-open-login');
    this.authBtnLabel = document.getElementById('auth-btn-label');
    this.fbModeBadge = document.getElementById('firebase-mode-badge');
    this.loggedUserInfoCard = document.getElementById('logged-user-info');
    this.loggedUserEmail = document.getElementById('logged-user-email');

    // HUD
    this.gameTitle = document.getElementById('game-title');
    this.gameCombo = document.getElementById('game-combo-display');
    this.gameTimerVal = document.getElementById('game-timer');
    this.gameScoreVal = document.getElementById('game-score');

    this.stages = {
      bubble: document.getElementById('game-stage-bubble'),
      cannon: document.getElementById('game-stage-cannon'),
      card: document.getElementById('game-stage-card')
    };
  }

  bindEvents() {
    document.getElementById('btn-home').addEventListener('click', () => this.showView('home'));

    this.btnSound.addEventListener('click', () => {
      sounds.enabled = !sounds.enabled;
      this.soundIcon.textContent = sounds.enabled ? '🔊' : '🔇';
    });

    // Login modal triggers
    this.btnOpenLogin.addEventListener('click', () => {
      if (store.currentUser) {
        this.openProfileModal();
      } else {
        this.modalLogin.classList.add('active');
      }
    });
    document.getElementById('btn-close-login-modal').addEventListener('click', () => {
      this.modalLogin.classList.remove('active');
    });

    // Firebase Auth Buttons
    document.getElementById('btn-google-login').addEventListener('click', async () => {
      try {
        this.authErrorMsg.style.display = 'none';
        await loginWithGoogle();
        this.modalLogin.classList.remove('active');
      } catch (err) {
        this.authErrorMsg.textContent = err.message || 'Google 로그인에 실패했습니다.';
        this.authErrorMsg.style.display = 'block';
      }
    });

    document.getElementById('btn-anon-login').addEventListener('click', async () => {
      try {
        this.authErrorMsg.style.display = 'none';
        await loginAnonymouslyUser();
        this.modalLogin.classList.remove('active');
      } catch (err) {
        this.authErrorMsg.textContent = err.message || '익명 로그인에 실패했습니다.';
        this.authErrorMsg.style.display = 'block';
      }
    });

    document.getElementById('btn-logout').addEventListener('click', async () => {
      await logoutUser();
      this.modalProfile.classList.remove('active');
    });

    // Profile modal
    document.getElementById('btn-edit-profile').addEventListener('click', () => this.openProfileModal());
    document.getElementById('btn-close-profile-modal').addEventListener('click', () => {
      this.modalProfile.classList.remove('active');
    });
    document.getElementById('btn-save-profile').addEventListener('click', () => {
      const val = this.inputNickname.value.trim();
      if (val) {
        store.user.nickname = val;
        store.saveUser();
        this.renderHeader();
        this.modalProfile.classList.remove('active');
      }
    });

    // Menu Cards
    document.querySelectorAll('.game-card').forEach(card => {
      card.addEventListener('click', () => {
        const gameType = card.dataset.game;
        this.startMiniGame(gameType);
      });
    });

    document.getElementById('btn-enter-boss').addEventListener('click', () => this.startBossRaid());

    // Nav Bar
    document.getElementById('btn-hall-of-fame').addEventListener('click', () => this.showRanking());
    document.getElementById('btn-my-stats').addEventListener('click', () => this.openProfileModal());

    // Quit buttons
    document.getElementById('btn-quit-game').addEventListener('click', () => {
      this.stopActiveGame();
      this.showView('home');
    });
    document.getElementById('btn-quit-boss').addEventListener('click', () => {
      this.stopBossGame();
      this.showView('home');
    });

    // Ranking tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentRankingTab = btn.dataset.tab;
        this.renderRankingTable();
      });
    });
    document.getElementById('btn-back-from-ranking').addEventListener('click', () => this.showView('home'));

    // Result modals
    document.getElementById('btn-result-ok').addEventListener('click', () => {
      this.modalResult.classList.remove('active');
      this.showView('home');
    });
    document.getElementById('btn-boss-result-home').addEventListener('click', () => {
      this.modalBossResult.classList.remove('active');
      this.showView('home');
    });
    document.getElementById('btn-boss-result-hof').addEventListener('click', () => {
      this.modalBossResult.classList.remove('active');
      this.showRanking();
    });
  }

  initAuth() {
    if (isFirebaseConfigured) {
      this.fbModeBadge.textContent = '🔥 Firebase 실시간 클라우드 동기화 중';
      this.fbModeBadge.style.background = 'rgba(16, 185, 129, 0.15)';
      this.fbModeBadge.style.color = '#6ee7b7';
      this.fbModeBadge.style.borderColor = 'rgba(16, 185, 129, 0.3)';

      subscribeAuthChange(async (user) => {
        store.currentUser = user;
        if (user) {
          this.authBtnLabel.textContent = user.isAnonymous ? '익명 마법사' : (user.displayName || '구글 마법사');
          document.getElementById('user-avatar-icon').textContent = user.isAnonymous ? '🕵️' : '🔑';
          
          if (user.displayName && store.user.nickname === '초보마법사') {
            store.user.nickname = user.displayName;
          }

          // Fetch cloud user data
          const cloudData = await getUserDataFromFirestore(user.uid);
          if (cloudData) {
            store.user = { ...store.user, ...cloudData };
          }
          store.saveUser();
          this.renderHeader();
        } else {
          this.authBtnLabel.textContent = '로그인';
          document.getElementById('user-avatar-icon').textContent = '👤';
        }
      });
    } else {
      this.fbModeBadge.textContent = 'ℹ️ Firebase 설정 안내 (.env 에 키 설정 시 활성화)';
    }
  }

  openProfileModal() {
    this.inputNickname.value = store.user.nickname;
    if (store.currentUser) {
      this.loggedUserInfoCard.style.display = 'block';
      this.loggedUserEmail.textContent = store.currentUser.isAnonymous 
        ? '익명 계정 (Google 계정으로 연동 가능)' 
        : (store.currentUser.email || store.currentUser.displayName);
    } else {
      this.loggedUserInfoCard.style.display = 'none';
    }
    this.modalProfile.classList.add('active');
  }

  renderHeader() {
    this.elNickname.textContent = store.user.nickname;
    this.elGold.textContent = store.user.gold.toLocaleString();
  }

  showView(viewName) {
    Object.keys(this.views).forEach(name => {
      if (name === viewName) {
        this.views[name].classList.add('active');
      } else {
        this.views[name].classList.remove('active');
      }
    });
    this.currentView = viewName;
  }

  // --- MINIGAMES CONTROLLER ---
  startMiniGame(gameType) {
    this.stopActiveGame();
    this.showView('game');

    Object.values(this.stages).forEach(stage => stage.classList.remove('active'));
    this.stages[gameType].classList.add('active');

    this.score = 0;
    this.combo = 0;
    this.gameScoreVal.textContent = '0';
    this.gameCombo.textContent = 'COMBO 0';

    let duration = 25;
    if (gameType === 'bubble') {
      this.gameTitle.textContent = '🎴 짝꿍 카드 고르기';
      duration = 25;
      this.initSimpleCardGame();
    } else if (gameType === 'cannon') {
      this.gameTitle.textContent = '🎯 스피드 대포 짝꿍';
      duration = 25;
      this.initCannonGame();
    } else if (gameType === 'card') {
      this.gameTitle.textContent = '🃏 마법 카드 타임어택';
      duration = 30;
      this.initCardGame();
    }

    this.timeLeft = duration;
    this.gameTimerVal.textContent = this.timeLeft;

    this.gameTimer = setInterval(() => {
      this.timeLeft--;
      this.gameTimerVal.textContent = this.timeLeft;
      if (this.timeLeft <= 0) {
        this.endMiniGame(gameType);
      }
    }, 1000);
  }

  stopActiveGame() {
    if (this.gameTimer) {
      clearInterval(this.gameTimer);
      this.gameTimer = null;
    }
  }

  addScore(points) {
    this.combo++;
    const bonus = Math.floor(points * (1 + this.combo * 0.15));
    this.score += bonus;
    this.gameScoreVal.textContent = this.score;
    this.gameCombo.textContent = `COMBO ${this.combo}`;
    sounds.playPop();
  }

  resetCombo() {
    this.combo = 0;
    this.gameCombo.textContent = 'COMBO 0';
    sounds.playWrong();
  }

  endMiniGame(gameType) {
    this.stopActiveGame();

    let baseGold = Math.floor(this.score / 15);
    if (baseGold < 5) baseGold = 5;
    
    store.addGold(baseGold);
    store.incrementClears();
    this.renderHeader();

    document.getElementById('result-icon').textContent = '🎉';
    document.getElementById('result-title').textContent = '게임 클리어!';
    document.getElementById('result-desc').textContent = `${this.gameTitle.textContent} 수련 완료!`;
    document.getElementById('result-score').textContent = this.score;
    document.getElementById('result-gold').textContent = `+${baseGold} G`;

    this.modalResult.classList.add('active');
    sounds.playVictory();
  }

  // --- GAME 1: SIMPLE CARD PAIR ---
  initSimpleCardGame() {
    const container = document.getElementById('simple-card-grid');
    container.innerHTML = '';
    this.selectedSimpleCards = [];

    const numbers = [];
    for (let i = 0; i < 3; i++) {
      const a = Math.floor(Math.random() * 9) + 1;
      const b = 10 - a;
      numbers.push(a, b);
    }
    numbers.sort(() => Math.random() - 0.5);

    numbers.forEach((val) => {
      const card = document.createElement('div');
      card.className = 'simple-card';
      card.textContent = val;
      card.dataset.val = val;

      card.addEventListener('click', () => this.handleSimpleCardClick(card));
      container.appendChild(card);
    });
  }

  handleSimpleCardClick(card) {
    if (card.classList.contains('selected') || card.classList.contains('match-pop')) return;

    card.classList.add('selected');
    this.selectedSimpleCards.push(card);

    if (this.selectedSimpleCards.length === 2) {
      const [c1, c2] = this.selectedSimpleCards;
      const v1 = parseInt(c1.dataset.val);
      const v2 = parseInt(c2.dataset.val);

      if (v1 + v2 === 10) {
        c1.classList.add('match-pop');
        c2.classList.add('match-pop');
        this.addScore(100);

        setTimeout(() => {
          const newA = Math.floor(Math.random() * 9) + 1;
          const newB = 10 - newA;

          c1.textContent = newA;
          c1.dataset.val = newA;
          c1.classList.remove('selected', 'match-pop');

          c2.textContent = newB;
          c2.dataset.val = newB;
          c2.classList.remove('selected', 'match-pop');
        }, 250);
      } else {
        this.resetCombo();
        setTimeout(() => {
          c1.classList.remove('selected');
          c2.classList.remove('selected');
        }, 300);
      }
      this.selectedSimpleCards = [];
    }
  }

  // --- GAME 2: CANNON PAIR ---
  initCannonGame() {
    this.nextCannonTurn();
  }

  nextCannonTurn() {
    const targetVal = Math.floor(Math.random() * 9) + 1;
    const correctVal = 10 - targetVal;

    document.getElementById('cannon-target-val').textContent = targetVal;

    const optionsContainer = document.getElementById('cannon-options-container');
    optionsContainer.innerHTML = '';

    const optionsSet = new Set([correctVal]);
    while (optionsSet.size < 4) {
      const rand = Math.floor(Math.random() * 9) + 1;
      optionsSet.add(rand);
    }

    const optionsArray = Array.from(optionsSet).sort(() => Math.random() - 0.5);

    optionsArray.forEach(val => {
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      btn.textContent = val;

      btn.addEventListener('click', () => {
        if (val === correctVal) {
          this.addScore(120);
          this.nextCannonTurn();
        } else {
          btn.classList.add('wrong-flash');
          this.resetCombo();
          setTimeout(() => btn.classList.remove('wrong-flash'), 400);
        }
      });

      optionsContainer.appendChild(btn);
    });
  }

  // --- GAME 3: CARD MATCH ---
  initCardGame() {
    const container = document.getElementById('card-grid');
    container.innerHTML = '';
    this.selectedCards = [];

    const numbers = [];
    for (let i = 0; i < 8; i++) {
      const a = Math.floor(Math.random() * 9) + 1;
      const b = 10 - a;
      numbers.push(a, b);
    }
    numbers.sort(() => Math.random() - 0.5);

    this.cardElements = [];

    numbers.forEach((val) => {
      const card = document.createElement('div');
      card.className = 'magic-card';
      card.textContent = val;
      card.dataset.val = val;

      card.addEventListener('click', () => this.handleCardClick(card));
      container.appendChild(card);
      this.cardElements.push(card);
    });
  }

  handleCardClick(card) {
    if (card.classList.contains('selected') || card.classList.contains('matched')) return;

    card.classList.add('selected');
    this.selectedCards.push(card);

    if (this.selectedCards.length === 2) {
      const [c1, c2] = this.selectedCards;
      const v1 = parseInt(c1.dataset.val);
      const v2 = parseInt(c2.dataset.val);

      if (v1 + v2 === 10) {
        this.addScore(150);
        c1.classList.add('matched');
        c2.classList.add('matched');

        const remaining = this.cardElements.filter(c => !c.classList.contains('matched'));
        if (remaining.length === 0) {
          setTimeout(() => this.initCardGame(), 300);
        }
      } else {
        this.resetCombo();
        setTimeout(() => {
          c1.classList.remove('selected');
          c2.classList.remove('selected');
        }, 300);
      }
      this.selectedCards = [];
    }
  }

  // --- BOSS RAID CONTROLLER ---
  startBossRaid() {
    const ENTRY_FEE = 50;
    if (store.user.gold < ENTRY_FEE) {
      alert(`보스전에 도전하려면 최소 ${ENTRY_FEE}G가 필요합니다!\n미니게임으로 골드를 더 모아보세요.`);
      return;
    }

    store.addGold(-ENTRY_FEE);
    this.renderHeader();

    this.showView('boss');
    this.bossQuizStep = 0;
    this.bossHp = 10;
    this.updateBossHpUI();

    this.bossStartTime = performance.now();
    this.bossTimerVal = document.getElementById('boss-timer-val');

    if (this.bossTimer) clearInterval(this.bossTimer);
    this.bossTimer = setInterval(() => {
      const elapsed = (performance.now() - this.bossStartTime) / 1000;
      this.bossTimerVal.textContent = elapsed.toFixed(2);
    }, 30);

    this.nextBossQuiz();
  }

  stopBossGame() {
    if (this.bossTimer) {
      clearInterval(this.bossTimer);
      this.bossTimer = null;
    }
  }

  updateBossHpUI() {
    document.getElementById('boss-hp-count').textContent = this.bossHp;
    document.getElementById('boss-hp-fill').style.width = `${(this.bossHp / 10) * 100}%`;
  }

  nextBossQuiz() {
    this.bossQuizStep++;
    if (this.bossQuizStep > 10) {
      this.completeBossRaid();
      return;
    }

    document.getElementById('quiz-current-step').textContent = this.bossQuizStep;

    const problemType = Math.floor(Math.random() * 4);
    let questionHTML = '';
    let correctAnswer = 0;

    if (problemType === 0) {
      const a = Math.floor(Math.random() * 9) + 1;
      correctAnswer = 10 - a;
      questionHTML = `${a} + <span class="blank-box">?</span> = 10`;
    } else if (problemType === 1) {
      const a = Math.floor(Math.random() * 9) + 1;
      correctAnswer = 10 - a;
      questionHTML = `10 - ${a} = <span class="blank-box">?</span>`;
    } else if (problemType === 2) {
      const a = Math.floor(Math.random() * 4) + 1;
      const b = Math.floor(Math.random() * (9 - a)) + 1;
      correctAnswer = 10 - (a + b);
      questionHTML = `${a} + ${b} + <span class="blank-box">?</span> = 10`;
    } else {
      const a = Math.floor(Math.random() * 9) + 1;
      correctAnswer = 10 - a;
      questionHTML = `<span class="blank-box">?</span> + ${a} = 10`;
    }

    document.getElementById('quiz-question-text').innerHTML = questionHTML;

    const answersContainer = document.getElementById('boss-answers-container');
    answersContainer.innerHTML = '';

    const choicesSet = new Set([correctAnswer]);
    while (choicesSet.size < 4) {
      const rand = Math.floor(Math.random() * 10);
      choicesSet.add(rand);
    }
    const choices = Array.from(choicesSet).sort(() => Math.random() - 0.5);

    choices.forEach(val => {
      const btn = document.createElement('button');
      btn.className = 'quiz-btn';
      btn.textContent = val;

      btn.addEventListener('click', () => {
        if (val === correctAnswer) {
          this.bossHp--;
          this.updateBossHpUI();
          sounds.playBossHit();

          const bossAvatar = document.getElementById('boss-avatar');
          bossAvatar.classList.add('hit');
          setTimeout(() => bossAvatar.classList.remove('hit'), 300);

          this.nextBossQuiz();
        } else {
          sounds.playWrong();
          btn.style.borderColor = '#ef4444';
          btn.style.background = 'rgba(239, 68, 68, 0.3)';
        }
      });

      answersContainer.appendChild(btn);
    });
  }

  completeBossRaid() {
    this.stopBossGame();

    const elapsedSec = parseFloat(((performance.now() - this.bossStartTime) / 1000).toFixed(2));

    store.addGold(150);
    const isNewBest = store.updateBossRecord(elapsedSec);
    this.renderHeader();

    document.getElementById('boss-result-time').textContent = `${elapsedSec.toFixed(2)} 초`;
    
    const newRecordTag = document.getElementById('boss-new-record-tag');
    newRecordTag.style.display = isNewBest ? 'inline-block' : 'none';

    this.modalBossResult.classList.add('active');
    sounds.playVictory();
  }

  // --- HALL OF FAME RENDERER ---
  async showRanking() {
    this.showView('ranking');
    await this.renderRankingTable();
  }

  async renderRankingTable() {
    const tbody = document.getElementById('ranking-tbody');
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px;">⏳ 랭킹 불러오는 중...</td></tr>';

    const scoreHeader = document.getElementById('ranking-score-header');

    let list = null;
    if (isFirebaseConfigured) {
      list = await fetchTop10Leaderboard(this.currentRankingTab);
    }

    if (!list) {
      // Fallback to local store data
      list = [...store.hallOfFame];
      if (this.currentRankingTab === 'bossTime') {
        list = list.filter(item => item.bossTime !== null && item.bossTime !== undefined);
        list.sort((a, b) => a.bossTime - b.bossTime);
      } else if (this.currentRankingTab === 'gold') {
        list.sort((a, b) => b.gold - a.gold);
      } else if (this.currentRankingTab === 'clears') {
        list.sort((a, b) => b.clears - a.clears);
      }
    }

    tbody.innerHTML = '';

    if (this.currentRankingTab === 'bossTime') {
      scoreHeader.textContent = '보스 클리어 타임';
    } else if (this.currentRankingTab === 'gold') {
      scoreHeader.textContent = '보유 골드';
    } else if (this.currentRankingTab === 'clears') {
      scoreHeader.textContent = '미니게임 클리어 수';
    }

    const top10 = list.slice(0, 10);

    top10.forEach((item, index) => {
      const tr = document.createElement('tr');
      if (item.name === store.user.nickname) {
        tr.className = 'my-rank-row';
      }

      const rank = index + 1;
      let rankBadge = `<span class="rank-badge rank-normal">${rank}</span>`;
      if (rank === 1) rankBadge = `<span class="rank-badge rank-1">🥇</span>`;
      else if (rank === 2) rankBadge = `<span class="rank-badge rank-2">🥈</span>`;
      else if (rank === 3) rankBadge = `<span class="rank-badge rank-3">🥉</span>`;

      let scoreDisplay = '';
      if (this.currentRankingTab === 'bossTime') {
        scoreDisplay = item.bossTime ? `${Number(item.bossTime).toFixed(2)} 초` : '-';
      } else if (this.currentRankingTab === 'gold') {
        scoreDisplay = `${(item.gold || 0).toLocaleString()} G`;
      } else {
        scoreDisplay = `${item.clears || 0} 회`;
      }

      tr.innerHTML = `
        <td>${rankBadge}</td>
        <td>${item.name || '익명'} ${item.name === store.user.nickname ? '<b>(나)</b>' : ''}</td>
        <td>${scoreDisplay}</td>
        <td>${item.date || '-'}</td>
      `;

      tbody.appendChild(tr);
    });
  }
}

// Global Initialization
window.addEventListener('DOMContentLoaded', () => {
  window.app = new AppController();
});
