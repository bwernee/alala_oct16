import { Component, OnInit, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { FirebaseService } from '../../services/firebase.service';
import type { Unsubscribe } from '@firebase/firestore';

@Component({
  selector: 'app-progress',
  templateUrl: './progress.page.html',
  styleUrls: ['./progress.page.scss'],
  standalone: false
})
export class ProgressPage implements OnInit, OnDestroy {
  @ViewChild('accuracyChart', { static: false }) accuracyChart!: ElementRef;

  selectedPeriod: string = 'today';
  customStartDate: string = '';
  customEndDate: string = '';
  isPatientMode = false;
  
  chart: any;
  chartLoaded = false;
  isLoading = true;

  // Add Firebase connection status properties
  isFirebaseConnected: boolean = false;
  dataSource: string = 'Loading...';

  overallStats = {
    accuracy: 0,
    avgTimePerCard: 0,
    totalCards: 0,
    skippedCards: 0
  };

  categoryStats: any[] = [
    { name: 'People',        icon: '👤', accuracy: 0, cardsPlayed: 0, avgTime: 0 },
    { name: 'Places',        icon: '📍', accuracy: 0, cardsPlayed: 0, avgTime: 0 },
    { name: 'Objects',       icon: '📦', accuracy: 0, cardsPlayed: 0, avgTime: 0 },
    { name: 'Category Match',icon: '🧩', accuracy: 0, cardsPlayed: 0, avgTime: 0 }
  ];

  recentSessions: any[] = [];
  insights: any[] = [];
  hasDataForPeriod: boolean = false;

  // Firebase real-time subscription
  private progressUnsub?: Unsubscribe;

  constructor(private firebaseService: FirebaseService) {}

  async ngOnInit() {
    await this.loadChartJS();
    await this.loadProgressData();
    this.generateInsights();
    if (this.chartLoaded) {
      await this.createChart();
    }

    // Subscribe to real-time game sessions for live updates
    this.subscribeToGameSessions();

    // Listen for user login events to refresh data
    window.addEventListener('user-logged-in', (e: any) => {
      console.log('Progress page: User logged in event received', e.detail);
      this.loadProgressData();
      this.generateInsights();
      if (this.chartLoaded) {
        this.createChart();
      }
      this.subscribeToGameSessions();
    });
  }

  ngOnDestroy() {
    try {
      this.progressUnsub?.();
    } catch {}
  }

  async loadChartJS() {
    try {
      if ((window as any).Chart) {
        this.chartLoaded = true;
        console.log('📈 Chart.js already loaded');
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/chart.js';
      script.onload = () => {
        this.chartLoaded = true;
        console.log('📈 Chart.js loaded successfully');
      };
      script.onerror = () => {
        console.error('Failed to load Chart.js');
        this.chartLoaded = false;
      };
      document.head.appendChild(script);
    } catch (error) {
      console.error('Failed to load Chart.js:', error);
      this.chartLoaded = false;
    }
  }

  /**
   * Load progress data (attempt Firebase first, but always set
   * connection flag based on whether Firebase read succeeded).
   */
  async loadProgressData() {
    try {
      console.log('📊 Loading progress data...');
      this.isLoading = true;

      // Prefer Firebase. Try to get sessions; if call succeeds we treat Firebase as connected,
      // even if it returns zero sessions (that means user has no sessions yet).
      let sessions: any[] = [];
      try {
        sessions = await this.firebaseService.getUserGameSessions();
        this.isFirebaseConnected = true;
        this.dataSource = 'Firebase';
        console.log(`📊 Fetched ${sessions.length} sessions from Firebase`);
      } catch (fbErr) {
        console.warn('📊 Firebase fetch failed, falling back to cached/local data', fbErr);
        this.isFirebaseConnected = false;
        // fallback to cached data
        sessions = this.firebaseService.getCachedData('gameSessions', []);
        if (!sessions || sessions.length === 0) {
          // last fallback: user-scoped localStorage key
          const uid = localStorage.getItem('userId');
          const localKey = uid ? `gameSessions:${uid}` : 'gameSessions';
          const raw = localStorage.getItem(localKey) || localStorage.getItem('gameSessions') || '[]';
          try { sessions = JSON.parse(raw); } catch { sessions = []; }
          this.dataSource = sessions && sessions.length > 0 ? 'Local Storage' : 'No Data';
        } else {
          this.dataSource = 'Cached Data';
        }
        console.log(`📊 Using ${this.dataSource} (${sessions.length})`);
      }

      // compute stats & chart (respect current selectedPeriod for the cards/stats)
      const filtered = this.filterSessionsByPeriod(sessions || []);
      if (filtered && filtered.length > 0) {
        this.calculateOverallStats(filtered);
        this.calculateCategoryStats(filtered);
        this.loadRecentSessions(filtered);
        this.firebaseService.cacheData('gameSessions', sessions);
      } else {
        // zeroed out if empty
        this.overallStats = { accuracy: 0, avgTimePerCard: 0, totalCards: 0, skippedCards: 0 };
        this.categoryStats.forEach(c => { c.accuracy = 0; c.cardsPlayed = 0; c.avgTime = 0; });
        this.recentSessions = [];
      }

      this.isLoading = false;
    } catch (error) {
      console.error('Error loading progress data:', error);
      this.dataSource = 'Error';
      this.isLoading = false;
    }
  }

  calculateOverallStats(sessions: any[]) {
    if (sessions.length === 0) {
      this.overallStats = {
        accuracy: 0,
        avgTimePerCard: 0,
        totalCards: 0,
        skippedCards: 0
      };
      return;
    }

    const totalQuestions = sessions.reduce((sum, s) => sum + (s.totalQuestions || 0), 0);
    const totalCorrect = sessions.reduce((sum, s) => sum + (s.correctAnswers || 0), 0);
    const totalTime = sessions.reduce((sum, s) => sum + (s.totalTime || 0), 0);
    const totalSkipped = sessions.reduce((sum, s) => sum + (s.skipped || 0), 0);

    this.overallStats = {
      accuracy: totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0,
      avgTimePerCard: totalQuestions > 0 ? Math.round(totalTime / totalQuestions) : 0,
      totalCards: totalQuestions,
      skippedCards: totalSkipped
    };

    console.log(`📊 Overall Stats: ${totalCorrect}/${totalQuestions} = ${this.overallStats.accuracy}%`);
  }

  calculateCategoryStats(sessions: any[]) {
    // Reset baseline
    this.categoryStats = [
      { name: 'People',        icon: '👤', accuracy: 0, cardsPlayed: 0, avgTime: 0 },
      { name: 'Places',        icon: '📍', accuracy: 0, cardsPlayed: 0, avgTime: 0 },
      { name: 'Objects',       icon: '📦', accuracy: 0, cardsPlayed: 0, avgTime: 0 },
      { name: 'Category Match',icon: '🧩', accuracy: 0, cardsPlayed: 0, avgTime: 0 }
    ];

    const byName = (name: string) => this.categoryStats.find(c => c.name === name)!;

    const accumulate = (catName: string, sArr: any[]) => {
      if (sArr.length === 0) return;
      let totalQuestions = 0, totalCorrect = 0, totalTime = 0;
      sArr.forEach(s => {
        totalQuestions += s.totalQuestions || 0;
        totalCorrect  += s.correctAnswers || 0;
        totalTime     += s.totalTime || 0;
      });
      const row = byName(catName);
      row.cardsPlayed = totalQuestions;
      row.accuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
      row.avgTime = totalQuestions > 0 ? Math.round(totalTime / totalQuestions) : 0;
    };

    const norm = (s: any) => (s.category || '').toLowerCase();
    const peopleSessions  = sessions.filter(s => norm(s) === 'people'  || norm(s) === 'name-that-memory-people' || norm(s).includes('name-that-memory'));
    const placesSessions  = sessions.filter(s => norm(s) === 'places'  || norm(s) === 'name-that-memory-places');
    const objectsSessions = sessions.filter(s => norm(s) === 'objects' || norm(s) === 'name-that-memory-objects');
    const cmSessions      = sessions.filter(s => norm(s) === 'category-match' || norm(s) === 'categorymatch' || norm(s) === 'category-match');

    accumulate('People', peopleSessions);
    accumulate('Places', placesSessions);
    accumulate('Objects', objectsSessions);
    accumulate('Category Match', cmSessions);
  }

  loadRecentSessions(sessions: any[]) {
    if (sessions.length === 0) {
      this.recentSessions = [];
      return;
    }

    this.recentSessions = sessions
      .slice() // copy
      .sort((a, b) => new Date(b.timestamp || b.createdAt || 0).getTime() - new Date(a.timestamp || a.createdAt || 0).getTime())
      .slice(0, 5)
      .map(session => ({
        date: new Date(session.timestamp || session.createdAt || Date.now()),
        category: this.formatCategoryName(session.category),
        accuracy: Math.round(((session.correctAnswers || 0) / (session.totalQuestions || 1)) * 100),
        correctAnswers: session.correctAnswers,
        totalQuestions: session.totalQuestions,
        duration: Math.round((session.totalTime || 0) / 60),
        skipped: session.skipped || 0
      }));
  }

  private formatCategoryName(category: string): string {
    if (!category) return 'Unknown';
    if (category.toLowerCase() === 'category-match') return 'Category Match';
    return category.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  }

  /** Create the Chart.js chart using computed chart data */
  async createChart() {
    if (!this.accuracyChart || !this.chartLoaded || !(window as any).Chart) {
      console.log('Chart creation skipped - missing requirements');
      return;
    }

    try {
      const ctx = this.accuracyChart.nativeElement.getContext('2d');
      const chartData = await this.getChartData();

      if (this.chart) {
        this.chart.destroy();
      }

      this.chart = new (window as any).Chart(ctx, {
        type: 'line',
        data: chartData,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: true,
              position: 'bottom'
            },
            tooltip: {
              mode: 'index',
              intersect: false
            }
          },
          interaction: {
            mode: 'index',
            intersect: false
          },
          scales: {
            y: {
              beginAtZero: true,
              max: 100,
              ticks: {
                callback: function(value: any) {
                  return value + '%';
                }
              }
            }
          },
          elements: {
            line: {
              tension: 0.3,
              borderWidth: 2
            },
            point: {
              radius: 3
            }
          }
        }
      });

      console.log('📈 Chart created successfully');
    } catch (error) {
      console.error('Error creating chart:', error);
    }
  }

  /**
   * Get chart data for current period using Firebase (preferred) or cached/local fallback.
   * Produces labels array and 4 datasets (people, places, objects, category-match).
   */
  async getChartData() {
    console.log(`📈 Getting chart data for period: ${this.selectedPeriod}`);
    try {
      // Fetch sessions (prefer Firebase)
      let sessions: any[] = [];
      try {
        sessions = await this.firebaseService.getUserGameSessions();
        this.isFirebaseConnected = true;
        this.dataSource = 'Firebase';
      } catch (fbErr) {
        console.warn('📈 Firebase sessions fetch failed; using cached/local sessions', fbErr);
        this.isFirebaseConnected = false;
        sessions = this.firebaseService.getCachedData('gameSessions', []);
        if ((!sessions || sessions.length === 0)) {
          const uid = localStorage.getItem('userId');
          const localKey = uid ? `gameSessions:${uid}` : 'gameSessions';
          const raw = localStorage.getItem(localKey) || '[]';
          try { sessions = JSON.parse(raw); } catch { sessions = []; }
        }
      }

      if (!sessions || sessions.length === 0) {
        console.log('📈 No sessions available for chart');
        this.hasDataForPeriod = false;
        // return default empty chart structure with 4 series and single "No Data" label
        const labels = ['No Data'];
        const emptyDataset = (label: string, color: string) => ({
          label,
          data: [0],
          borderColor: color,
          backgroundColor: color + '33',
          fill: false,
          tension: 0.3
        });
        return {
          labels,
          datasets: [
            emptyDataset('Name That Memory - People', '#3b82f6'),
            emptyDataset('Name That Memory - Places', '#10b981'),
            emptyDataset('Name That Memory - Objects', '#f59e0b'),
            emptyDataset('Category Match', '#ef4444')
          ]
        } as any;
      }

      // Build labels (date buckets) based on selectedPeriod and available session dates
      const dateRange = this.getChartDateRangeFromSessions(sessions);
      const labels = dateRange.map(d => d.label);

      // Group sessions into the same bucket keys
      const grouped = this.groupSessionsIntoBuckets(sessions, dateRange);

      // Category definitions for datasets
      const cats = [
        { key: 'people', label: 'Name That Memory - People', color: '#3b82f6' },
        { key: 'places', label: 'Name That Memory - Places', color: '#10b981' },
        { key: 'objects', label: 'Name That Memory - Objects', color: '#f59e0b' },
        { key: 'category-match', label: 'Category Match', color: '#ef4444' }
      ];

      // For each category, build an array of accuracy values aligned with labels
      const datasets = cats.map(cat => {
        const data = dateRange.map(dr => {
          const bucketKey = dr.key;
          const bucketSessions: any[] = grouped[bucketKey] ? grouped[bucketKey].filter((s: any) => this.isSessionInCategory(s, cat.key)) : [];
          if (!bucketSessions || bucketSessions.length === 0) return 0;
          const totalCorrect = bucketSessions.reduce((sum, s) => sum + (s.correctAnswers || 0), 0);
          const totalQuestions = bucketSessions.reduce((sum, s) => sum + (s.totalQuestions || 0), 0);
          return totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
        });

        return {
          label: cat.label,
          data,
          borderColor: cat.color,
          backgroundColor: cat.color + '33',
          fill: false,
          tension: 0.3
        } as any;
      });

      this.hasDataForPeriod = true;
      const chartData = { labels, datasets };
      console.log('📈 Chart data generated:', chartData);
      return chartData;
    } catch (error) {
      console.error('Error generating chart data:', error);
      return { labels: ['Error'], datasets: [] } as any;
    }
  }

  // Decide whether a session belongs to a category key
  private isSessionInCategory(session: any, catKey: string): boolean {
  const c = (session.category || '').toString().toLowerCase().replace(/\s+/g, '-'); // normalize spaces to dash
  if (catKey === 'category-match') {
    return c === 'category-match' || c === 'categorymatch' || c === 'category match';
  } else {
    return c === catKey || c === `name-that-memory-${catKey}`;
  }
}



  /**
   * Build date range buckets based on the selectedPeriod and available sessions.
   * Returns array of { key, label, dateStart, dateEnd }.
   * - key: internal string used to group sessions
   * - label: display label for chart x-axis
   *
   * CHANGED: Removed 'all' handling. Implemented:
   *  - 'today' => last 7 days (labels: Mon, Oct 6)
   *  - 'week'  => last 4 weekly buckets (labels: Week 1..4)
   *  - 'month' => last 4 monthly buckets (labels: Month 1..4)
   */
  private getChartDateRangeFromSessions(sessions: any[]) {
    const now = new Date();
    const buckets: Array<{ key: string; label: string; start: Date; end: Date }> = [];

    // TODAY — show daily buckets starting from yesterday
if (this.selectedPeriod === 'today') {
  const now = new Date();
  const startDate = new Date();
  startDate.setDate(now.getDate() - 2); // yesterday
  startDate.setHours(0, 0, 0, 0);

  const endDate = new Date();
  endDate.setHours(23, 59, 59, 999);

  for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
    const key = d.toISOString().split('T')[0];
    const label = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); // e.g., "Sat, Oct 5"
    const dayStart = new Date(d);
    const dayEnd = new Date(d);
    dayEnd.setHours(23, 59, 59, 999);
    buckets.push({ key, label, start: dayStart, end: dayEnd });
  }

  return buckets;
}


    // WEEK — 4 weekly buckets with only first day as label
if (this.selectedPeriod === 'week') {
  for (let i = 3; i >= 0; i--) {
    const weekEnd = new Date();
    weekEnd.setDate(now.getDate() - (i * 7));
    weekEnd.setHours(23,59,59,999);
    const weekStart = new Date(weekEnd.getTime() - (7 * 24 * 3600 * 1000) + 1);

    const key = `${weekStart.toISOString().split('T')[0]}_${weekEnd.toISOString().split('T')[0]}`;
    const label = weekStart.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); // e.g., "Mon, Oct 6"
    buckets.push({ key, label, start: weekStart, end: weekEnd });
  }
  return buckets;
}

// MONTH — 4 monthly buckets with month name only
if (this.selectedPeriod === 'month') {
  for (let i = 3; i >= 0; i--) {
    const monthCursor = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const monthStart = new Date(year, month, 1, 0,0,0,0);
    const monthEnd = new Date(year, month + 1, 0, 23,59,59,999); // last day of month

    const key = `${monthStart.getFullYear()}-${String(monthStart.getMonth()+1).padStart(2,'0')}`;
    const label = monthStart.toLocaleDateString('en-US', { month: 'short' }); // e.g., "Aug"
    buckets.push({ key, label, start: monthStart, end: monthEnd });
  }
  return buckets;
}




    // CUSTOM — fallback to day-by-day between selected custom dates
    if (this.selectedPeriod === 'custom') {
      const start = this.customStartDate ? new Date(this.customStartDate) : new Date();
      const end = this.customEndDate ? new Date(this.customEndDate) : new Date();
      // normalize
      start.setHours(0,0,0,0);
      end.setHours(23,59,59,999);
      const cur = new Date(start);
      while (cur <= end) {
        const key = cur.toISOString().split('T')[0];
        const label = cur.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        buckets.push({ key, label, start: new Date(cur), end: new Date(cur.getTime() + 24*3600*1000 - 1) });
        cur.setDate(cur.getDate() + 1);
      }
      return buckets;
    }

    // Default (fallback): produce last 7 days
    {
      for (let i = 6; i >= 0; i--) {
        const dStart = new Date();
        dStart.setDate(dStart.getDate() - i);
        dStart.setHours(0,0,0,0);
        const dEnd = new Date(dStart.getTime() + 24*3600*1000 - 1);
        const key = dStart.toISOString().split('T')[0];
        const label = dStart.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        buckets.push({ key, label, start: dStart, end: dEnd });
      }
      return buckets;
    }
  }

  /**
   * Group sessions into the date/month buckets described by dateRange.
   * Returns a map: { bucketKey: [sessions] }
   */
  private groupSessionsIntoBuckets(sessions: any[], dateRange: Array<{ key: string; label: string; start: Date; end: Date }>) {
    const map: Record<string, any[]> = {};
    for (const dr of dateRange) map[dr.key] = [];
    for (const s of sessions) {
      const ts = (s.timestamp || s.createdAt || 0);
      const d = new Date(ts);
      for (const dr of dateRange) {
        if (d >= dr.start && d <= dr.end) {
          map[dr.key].push(s);
          break;
        }
      }
    }
    return map;
  }

  /**
   * Update the existing chart (replace labels + datasets)
   */
  async updateChart() {
    if (!this.chart) {
      await this.createChart();
      return;
    }
    try {
      const chartData = await this.getChartData();
      // replace labels
      this.chart.data.labels = chartData.labels;
      // replace datasets (remove all and push new ones)
      this.chart.data.datasets = chartData.datasets;
      this.chart.options.scales!.x!.title!.text = this.getXAxisTitle();
      this.chart.update('active');
      console.log('📈 Chart updated for period:', this.selectedPeriod);
    } catch (error) {
      console.error('Error updating chart:', error);
    }
  }

  getXAxisTitle(): string {
  switch (this.selectedPeriod) {
    case 'today':
      return 'Days';
    case 'week':
      return 'Weeks';
    case 'month':
      return 'Months';
    default:
      return '';
  }
}

  async forceRefresh() {
    console.log('🔄 Force refreshing progress data...');
    try {
      // Clear local cache and reload
      localStorage.removeItem('gameSessions');
      await this.loadProgressData();
      this.generateInsights();
      if (this.chart) {
        await this.updateChart();
      } else if (this.chartLoaded) {
        await this.createChart();
      }
      console.log('✅ Progress data refreshed');
    } catch (error) {
      console.error('❌ Error refreshing progress data:', error);
    }
  }

  generateInsights() {
    this.insights = [];

    if (this.overallStats.accuracy >= 80) {
      this.insights.push({
        icon: '🎯',
        title: 'Excellent Accuracy',
        message: `Great job! Your accuracy of ${this.overallStats.accuracy}% shows strong memory retention.`
      });
    } else if (this.overallStats.accuracy >= 60) {
      this.insights.push({
        icon: '👍',
        title: 'Good Progress',
        message: `You're doing well with ${this.overallStats.accuracy}% accuracy. Keep practicing!`
      });
    } else if (this.overallStats.accuracy > 0) {
      this.insights.push({
        icon: '💪',
        title: 'Keep Practicing',
        message: 'Practice makes perfect! Try focusing on accuracy over speed.'
      });
    }

    if (this.overallStats.avgTimePerCard > 10) {
      this.insights.push({
        icon: '⏰',
        title: 'Take Your Time',
        message: 'No rush! Taking time to think helps with memory formation.'
      });
    }

    if (this.categoryStats.length > 0) {
      const bestCategory = this.categoryStats.reduce((best, current) => current.accuracy > best.accuracy ? current : best);
      if (bestCategory.accuracy > 0) {
        this.insights.push({
          icon: '🌟',
          title: 'Strongest Category',
          message: `You excel at ${bestCategory.name} with ${bestCategory.accuracy}% accuracy!`
        });
      }
    }
  }

  getAccuracyClass(accuracy: number): string {
    if (accuracy >= 80) return 'excellent';
    if (accuracy >= 60) return 'good';
    return 'needs-improvement';
  }

  async exportData() {
    try {
      const allData = {
        overallStats: this.overallStats,
        categoryStats: this.categoryStats,
        recentSessions: this.recentSessions,
        exportDate: new Date().toISOString(),
        source: this.dataSource
      };

      const dataStr = JSON.stringify(allData, null, 2);
      const dataBlob = new Blob([dataStr], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(dataBlob);
      link.download = `progress-report-${new Date().toISOString().split('T')[0]}.json`;
      link.click();
    } catch (error) {
      console.error('Error exporting data:', error);
    }
  }

  // Static method for other pages to save game sessions
  static async saveGameSession(firebaseService: FirebaseService, sessionData: {
  category: string;
  totalQuestions: number;
  correctAnswers: number;
  skipped: number;
  totalTime: number;
  timestamp?: number;
}, progressPageInstance?: ProgressPage) {
  try {
    const sessionWithTimestamp = { ...sessionData, timestamp: sessionData.timestamp || Date.now() };

    // Save to Firebase
    await firebaseService.saveGameSession(sessionWithTimestamp);

    // Save to localStorage as backup
    const uid = localStorage.getItem('userId');
    const key = uid ? `gameSessions:${uid}` : 'gameSessions';
    const sessions = JSON.parse(localStorage.getItem(key) || '[]');
    sessions.push(sessionWithTimestamp);
    localStorage.setItem(key, JSON.stringify(sessions));

    console.log('✅ Game session saved (Firebase + Local Storage)', sessionWithTimestamp);

    // Auto-refresh progress if instance is passed
    if (progressPageInstance) {
      await progressPageInstance.recalculateForCurrentFilter();
    }
  } catch (error) {
    console.error('Error saving game session:', error);
  }
}


  private getDateRangeFromSessions(sessions: any[]) {
  const now = new Date();
  const buckets: Array<{ key: string; label: string; start: Date; end: Date }> = [];

  // TODAY - only today
  if (this.selectedPeriod === 'today') {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    const label = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    buckets.push({ key: start.toISOString().split('T')[0], label, start, end });
    return buckets;
  }

  // WEEK - each week label = first day of that week with sessions
  if (this.selectedPeriod === 'week') {
    const firstSession = sessions
      .map(s => new Date(s.timestamp || s.createdAt || 0))
      .sort((a, b) => a.getTime() - b.getTime())[0] || now;

    let cursor = new Date(firstSession);
    cursor.setHours(0, 0, 0, 0);

    while (cursor <= now) {
      const start = new Date(cursor);
      const end = new Date(start.getTime() + 7 * 24 * 3600 * 1000 - 1);
      const label = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const key = `${start.toISOString().split('T')[0]}_${end.toISOString().split('T')[0]}`;
      buckets.push({ key, label, start, end });
      cursor.setDate(cursor.getDate() + 7);
    }
    return buckets;
  }

  // MONTH - label = month name of sessions
  if (this.selectedPeriod === 'month') {
    const monthsMap: Record<string, { start: Date; end: Date }> = {};
    sessions.forEach(s => {
      const d = new Date(s.timestamp || s.createdAt || 0);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      if (!monthsMap[key]) {
        const start = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
        const end = new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0);
        end.setMilliseconds(end.getMilliseconds() - 1);
        monthsMap[key] = { start, end };
      }
    });
    for (const [key, range] of Object.entries(monthsMap)) {
      const label = range.start.toLocaleDateString('en-US', { month: 'short' });
      buckets.push({ key, label, start: range.start, end: range.end });
    }
    return buckets.sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  // CUSTOM/YEAR - use selected dates
  if (this.selectedPeriod === 'custom' || this.selectedPeriod === 'year') {
    const start = this.customStartDate ? new Date(this.customStartDate) : new Date(now.getFullYear(), 0, 1);
    const end = this.customEndDate ? new Date(this.customEndDate) : now;
    buckets.push({ key: 'custom', label: `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`, start, end });
    return buckets;
  }

  return [];
}


  /**
   * getGameSessionData: tries Firebase first, fallback to cached/local.
   * Returns sessions filtered to current selected period.
   */
  async getGameSessionData() {
    try {
      let allSessions: any[] = [];
      try {
        allSessions = await this.firebaseService.getUserGameSessions();
        this.isFirebaseConnected = true;
        this.dataSource = 'Firebase';
      } catch (fbErr) {
        console.warn('getGameSessionData: firebase fetch failed', fbErr);
        this.isFirebaseConnected = false;
        allSessions = this.firebaseService.getCachedData('gameSessions', []);
        if ((!allSessions || allSessions.length === 0)) {
          const uid = localStorage.getItem('userId');
          const localKey = uid ? `gameSessions:${uid}` : 'gameSessions';
          const raw = localStorage.getItem(localKey) || '[]';
          try { allSessions = JSON.parse(raw); } catch { allSessions = []; }
        }
      }
      return this.filterSessionsByPeriod(allSessions);
    } catch (error) {
      console.error('Error getting game session data:', error);
    }
    return [];
  }

  filterSessionsByPeriod(sessions: any[]) {
  // All Time: include all sessions
  if (this.selectedPeriod === 'all') {
    return sessions.slice();
  }
  const dateBuckets = this.getDateRangeFromSessions(sessions); // pass sessions!
  if (!dateBuckets || dateBuckets.length === 0) return [];

  const start = dateBuckets[0].start;
  const end   = dateBuckets[dateBuckets.length - 1].end;

  return sessions.filter(session => {
    const ts = session.timestamp || session.createdAt || 0;
    const sessionDate = new Date(ts);
    return sessionDate >= start && sessionDate <= end;
  });
}


  onPeriodChange() {
    // Recalculate stats and chart for new period
    this.recalculateForCurrentFilter();
  }

  onCustomDateChange() {
    if (this.customStartDate && this.customEndDate) {
      this.recalculateForCurrentFilter();
    }
  }

  togglePatientMode() {
    this.isPatientMode = !this.isPatientMode;
    console.log('Patient mode toggled:', this.isPatientMode);
  }

  private subscribeToGameSessions() {
    try {
      this.firebaseService.subscribeToGameSessions((sessions) => {
        console.log('📊 Progress page: Received real-time game sessions:', sessions.length);
        const filtered = this.filterSessionsByPeriod(sessions);
        this.calculateOverallStats(filtered);
        this.calculateCategoryStats(filtered);
        this.loadRecentSessions(filtered);
        this.updateChart();
      });
    } catch (e) {
      console.error('Failed to subscribe to game sessions:', e);
    }
  }

  /** Recompute stats and chart for the currently selected period */
  private async recalculateForCurrentFilter() {
    const sessions = await this.getGameSessionData();
    this.calculateOverallStats(sessions);
    this.calculateCategoryStats(sessions);
    this.loadRecentSessions(sessions);
    await this.updateChart();
  }
}
