const CONFIG = {
    storageKey: 'habit-tracker-v3',
    themeKey: 'habit-tracker-theme',
    colors: {
        primary: '#4f46e5',
        primaryLight: 'rgba(79, 70, 229, 0.1)',
        success: '#22c55e',
        empty: '#f1f5f9',
        emptyDark: '#334155',
        textLight: '#434343',
        textDark: '#f1f5f9'
    },
    months: ["January","February","March","April","May","June","July","August","September","October","November","December"]
};

const apiKey = ""; 

// --- Helper: Get Local ISO Date ---
const getLocalISODate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const app = {
    data: {
        habits: [],
        currentDate: new Date(),
        isAiMode: false,
        coachMessage: null,
        theme: 'light',
        lastKnownToday: '' // Track the date to detect midnight changes
    },
    charts: { line: null, donut: null },

    init() {
        this.loadTheme();
        this.loadData();
        this.initCharts();
        
        // Set initial "today" and start monitoring for midnight
        this.data.lastKnownToday = getLocalISODate(new Date());
        this.startMidnightChecker();

        this.render();
        lucide.createIcons();
        if (this.data.habits.length > 0 && !this.data.coachMessage) {
            this.data.coachMessage = "Welcome back! Let's make today count.";
            this.updateCoachUI();
        }
    },

    // --- Auto-Refresh Logic ---
    startMidnightChecker() {
        // Check every minute (60,000 ms)
        setInterval(() => {
            const now = new Date();
            const nowStr = getLocalISODate(now);
            
            // If the local date string has changed since we last checked
            if (nowStr !== this.data.lastKnownToday) {
                console.log("Midnight rollover detected. Refreshing view.");
                this.data.lastKnownToday = nowStr;
                
                // Re-render the app. Because renderGrid() calls new Date() internally,
                // it will automatically unlock the new day's column.
                this.render();
            }
        }, 60000);
    },

    loadTheme() {
        const savedTheme = localStorage.getItem(CONFIG.themeKey);
        const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        this.data.theme = savedTheme || (systemPrefersDark ? 'dark' : 'light');
        this.applyTheme();
    },

    toggleTheme() {
        this.data.theme = this.data.theme === 'light' ? 'dark' : 'light';
        localStorage.setItem(CONFIG.themeKey, this.data.theme);
        this.applyTheme();
    },

    applyTheme() {
        const html = document.documentElement;
        const icon = document.getElementById('theme-icon');
        if (this.data.theme === 'dark') {
            html.classList.add('dark');
            icon.setAttribute('data-lucide', 'sun');
        } else {
            html.classList.remove('dark');
            icon.setAttribute('data-lucide', 'moon');
        }
        lucide.createIcons();
        if (this.charts.line) this.updateChartTheme();
    },

    updateChartTheme() {
        const isDark = this.data.theme === 'dark';
        const gridColor = isDark ? '#334155' : '#f1f5f9';
        const textColor = isDark ? '#94a3b8' : '#64748b';
        
        this.charts.line.options.scales.x.grid.color = 'transparent';
        this.charts.line.options.scales.y.grid.color = gridColor;
        this.charts.line.options.scales.x.ticks.color = textColor;
        this.charts.line.update();

        this.charts.donut.data.datasets[0].backgroundColor = [
            CONFIG.colors.primary, 
            isDark ? CONFIG.colors.emptyDark : CONFIG.colors.empty
        ];
        this.charts.donut.update();
    },

    loadData() {
        try {
            const saved = localStorage.getItem(CONFIG.storageKey);
            if (saved) {
                this.data.habits = JSON.parse(saved);
            } else {
                this.data.habits = [];
            }
        } catch (e) {
            console.error("Error loading data:", e);
            this.data.habits = [];
        }
    },

    saveData() {
        localStorage.setItem(CONFIG.storageKey, JSON.stringify(this.data.habits));
        this.calculateStats();
    },

    exportCSV() {
        if (this.data.habits.length === 0) {
            alert("No habits to export!");
            return;
        }
        const year = this.data.currentDate.getFullYear();
        const month = this.data.currentDate.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const monthName = CONFIG.months[month];

        let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += `Habit Name,Created At,Streak,Completion Rate (%),`;
        
        for(let i=1; i<=daysInMonth; i++) {
            csvContent += `${year}-${month+1}-${i},`;
        }
        csvContent += "\n";

        this.data.habits.forEach(habit => {
            let row = `"${habit.name}",${habit.createdAt.split('T')[0]},${this.calculateStreak(habit)},`;
            let monthlyCount = 0;
            let possibleDays = 0;
            let daysData = "";
            
            const createdAt = new Date(habit.createdAt);
            const createDateStr = getLocalISODate(createdAt);

            for(let i=1; i<=daysInMonth; i++) {
                const dateObj = new Date(year, month, i);
                const dateKey = getLocalISODate(dateObj);
                
                // Smart Count Logic for CSV
                if (dateKey >= createDateStr) {
                    possibleDays++;
                }

                const checked = habit.history[dateKey] ? true : false;
                if(checked) monthlyCount++;
                daysData += `${checked ? 'YES' : 'NO'},`;
            }
            
            const rate = possibleDays > 0 ? Math.round((monthlyCount / possibleDays) * 100) : 0;
            row += `${rate}%,${daysData}\n`;
            csvContent += row;
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `tackerkart_export_${year}_${monthName}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    },

    changeMonth(delta) {
        this.data.currentDate.setMonth(this.data.currentDate.getMonth() + delta);
        this.render();
    },

    handleAdd(e) {
        e.preventDefault();
        const input = document.getElementById('new-habit-input');
        const name = input.value.trim();
        if (!name) return;

        if (this.data.isAiMode) {
            this.fetchSuggestions(name);
        } else {
            this.addHabit(name);
            input.value = '';
        }
    },

    addHabit(name) {
        const newHabit = {
            id: crypto.randomUUID(),
            name: name,
            // Store strict creation time
            createdAt: new Date().toISOString(), 
            history: {}
        };
        
        this.data.habits.push(newHabit);
        this.saveData();
        this.renderGrid();
        
        if (this.data.isAiMode) {
            const chip = document.getElementById(`suggestion-${name.replace(/\s/g, '-')}`);
            if (chip) chip.remove();
        }
    },

    deleteHabit(id) {
        if (confirm('Delete this habit? History will be lost.')) {
            this.data.habits = this.data.habits.filter(h => h.id !== id);
            this.saveData();
            this.renderGrid();
        }
    },

    toggleCheck(habitId, dayOfMonth) {
        const habit = this.data.habits.find(h => h.id === habitId);
        if (!habit) return;

        const targetDate = new Date(
            this.data.currentDate.getFullYear(), 
            this.data.currentDate.getMonth(), 
            dayOfMonth
        );
        
        const dateKey = getLocalISODate(targetDate);
        const createdAtStr = getLocalISODate(new Date(habit.createdAt));
        
        // Prevent checking days before creation
        if (dateKey < createdAtStr) {
            alert("You can't check days before you created the habit!");
            return;
        }

        // Prevent checking future days
        const todayStr = getLocalISODate(new Date());
        if (dateKey > todayStr) {
            alert("You cannot mark habits for future days!");
            return;
        }

        const wasChecked = habit.history[dateKey];

        if (wasChecked) {
            delete habit.history[dateKey];
        } else {
            habit.history[dateKey] = true;
            this.checkDailyCompletion(dateKey);
        }

        this.saveData();
        this.renderGrid();
    },

    checkDailyCompletion(dateKey) {
        // Only consider habits that existed on this date
        const activeHabits = this.data.habits.filter(h => {
            const createdStr = getLocalISODate(new Date(h.createdAt));
            return dateKey >= createdStr;
        });
        
        if (activeHabits.length === 0) return;

        const allDone = activeHabits.every(h => h.history[dateKey]);
        
        if (allDone) {
            confetti({
                particleCount: 100,
                spread: 70,
                origin: { y: 0.6 },
                colors: [CONFIG.colors.primary, '#22c55e', '#f59e0b']
            });
        }
    },

    // --- Smart Calculations ---

    calculateStreak(habit) {
        let streak = 0;
        // Start from today (local) and go backwards
        const today = new Date();
        
        // If today is checked, streak is at least 1. If not, maybe yesterday was checked.
        let checkDate = new Date(today);
        let checkKey = getLocalISODate(checkDate);

        // If today isn't checked, we check if the streak ended yesterday
        if (!habit.history[checkKey]) {
                checkDate.setDate(checkDate.getDate() - 1);
                checkKey = getLocalISODate(checkDate);
        }

        while (habit.history[checkKey]) {
            streak++;
            checkDate.setDate(checkDate.getDate() - 1);
            checkKey = getLocalISODate(checkDate);
        }
        return streak;
    },

    calculateCompletionRate(habit, daysInMonth, year, month) {
        const createdAt = new Date(habit.createdAt);
        const createDateStr = getLocalISODate(createdAt);
        
        // End date is today (if in current month) or end of month (if past month)
        const today = new Date();
        const todayStr = getLocalISODate(today);
        
        let checks = 0;
        let possibleDays = 0;

        for (let i = 1; i <= daysInMonth; i++) {
            const currentDate = new Date(year, month, i);
            const currentKey = getLocalISODate(currentDate);

            // Don't count days in the future
            if (currentKey > todayStr) continue;

            // Don't count days before creation
            if (currentKey < createDateStr) continue;

            possibleDays++;
            if (habit.history[currentKey]) checks++;
        }

        // If created today and checked today: 1/1 = 100%
        if (possibleDays === 0) return 0;
        return Math.round((checks / possibleDays) * 100);
    },

    // --- AI Logic ---
    toggleAiMode() {
        this.data.isAiMode = !this.data.isAiMode;
        const btn = document.getElementById('ai-mode-btn');
        const input = document.getElementById('new-habit-input');
        const chipContainer = document.getElementById('ai-chips');

        if (this.data.isAiMode) {
            btn.className = "btn-hover px-3 py-2 rounded-lg text-sm font-medium border flex items-center gap-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800";
            input.placeholder = "Goal: e.g., 'Get Fit' or 'Learn Spanish'...";
            chipContainer.classList.remove('hidden');
        } else {
            btn.className = "btn-hover px-3 py-2 rounded-lg text-sm font-medium border flex items-center gap-2 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors";
            input.placeholder = "Add a new habit...";
            chipContainer.classList.add('hidden');
            chipContainer.innerHTML = '';
        }
    },

    async fetchSuggestions(goal) {
        const loader = document.getElementById('add-loader');
        const icon = document.getElementById('add-icon');
        loader.classList.remove('hidden');
        icon.classList.add('hidden');

        try {
            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{
                            parts: [{
                                text: `You are a helpful habit coach. The user wants to achieve: "${goal}". 
                                Suggest 3 short, specific daily habit names (max 5 words). 
                                Return ONLY a valid JSON array of strings. Example: ["Drink water", "Read 5 pages"].`
                            }]
                        }]
                    })
                }
            );
            const data = await response.json();
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
            const cleanText = text.replace(/```json|```/g, '').trim();
            const suggestions = JSON.parse(cleanText);
            this.renderSuggestions(suggestions);
            document.getElementById('new-habit-input').value = '';
        } catch (err) {
            this.renderSuggestions(["Do it for 5 mins", "Track progress", "Research topic"]);
        } finally {
            loader.classList.add('hidden');
            icon.classList.remove('hidden');
        }
    },

    async fetchCoachMessage() {
        const loader = document.getElementById('coach-loader');
        const textEl = document.getElementById('coach-text');
        loader.classList.remove('hidden');
        textEl.classList.add('hidden');
        const { overallPercentage } = this.getStatsData();
        try {
            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{
                            parts: [{
                                text: `User has completed ${overallPercentage}% of their habits this month. 
                                Give a short, punchy 1-sentence motivational quote or tip.`
                            }]
                        }]
                    })
                }
            );
            const data = await response.json();
            this.data.coachMessage = data.candidates?.[0]?.content?.parts?.[0]?.text;
        } catch (e) {
            this.data.coachMessage = "Small steps every day lead to big results.";
        } finally {
            loader.classList.add('hidden');
            textEl.classList.remove('hidden');
            this.updateCoachUI();
        }
    },

    // --- Rendering ---
    render() {
        this.renderHeader();
        this.renderGrid();
        this.calculateStats();
        this.updateCoachUI();
        this.applyTheme();
    },

    renderHeader() {
        const y = this.data.currentDate.getFullYear();
        const m = this.data.currentDate.getMonth();
        document.getElementById('display-year').textContent = y;
        document.getElementById('display-month').textContent = CONFIG.months[m];
    },

    renderSuggestions(list) {
        const container = document.getElementById('ai-chips');
        container.innerHTML = '';
        list.forEach(item => {
            const btn = document.createElement('button');
            btn.id = `suggestion-${item.replace(/\s/g, '-')}`;
            btn.className = "text-xs bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-800 transition-colors animate-fadeIn";
            btn.textContent = "+ " + item;
            btn.onclick = () => this.addHabit(item);
            container.appendChild(btn);
        });
    },

    updateCoachUI() {
        if (this.data.coachMessage) {
            document.getElementById('coach-text').textContent = `"${this.data.coachMessage}"`;
        }
    },

    renderGrid() {
        const container = document.getElementById('grid-container');
        const emptyState = document.getElementById('empty-state');
        const gridHeader = document.getElementById('grid-header');
        const gridBody = document.getElementById('grid-body');

        if (this.data.habits.length === 0) {
            emptyState.classList.remove('hidden');
            container.classList.add('hidden');
            return;
        } else {
            emptyState.classList.add('hidden');
            container.classList.remove('hidden');
        }

        const year = this.data.currentDate.getFullYear();
        const month = this.data.currentDate.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const todayStr = getLocalISODate(new Date());

        // CSS Grid Template: Name(220) | Days(fluid) | Rate(80) | Streak(60) | Del(50)
        const gridTemplate = `220px repeat(${daysInMonth}, minmax(36px, 1fr)) 80px 60px 50px`;
        gridHeader.style.gridTemplateColumns = gridTemplate;

        // Headers
        let headerHTML = `<div class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider text-left pl-3 pb-2">Habit</div>`;
        
        for (let i = 1; i <= daysInMonth; i++) {
            const dateObj = new Date(year, month, i);
            const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'narrow' });
            const dateStr = getLocalISODate(dateObj);
            const isToday = dateStr === todayStr;

            headerHTML += `
                <div class="flex flex-col items-center gap-1">
                    <span class="text-[10px] text-slate-400 dark:text-slate-500 font-medium">${dayName}</span>
                    <div class="w-7 h-7 flex items-center justify-center rounded-full text-xs font-bold ${isToday ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800'}">
                        ${i}
                    </div>
                </div>
            `;
        }
        headerHTML += `<div class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider text-center pb-2">Rate</div>`;
        headerHTML += `<div class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider text-center pb-2">Streak</div>`;
        headerHTML += `<div></div>`; 
        gridHeader.innerHTML = headerHTML;

        // Rows
        gridBody.innerHTML = '';
        
        this.data.habits.forEach(habit => {
            const row = document.createElement('div');
            row.className = "grid gap-2 items-center row-hover rounded-xl p-2 transition-colors border border-transparent hover:border-slate-100 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-800/50";
            row.style.gridTemplateColumns = gridTemplate;

            let rowHTML = `<div class="font-medium text-slate-700 dark:text-slate-200 truncate pr-4 pl-1" title="${habit.name}">${habit.name}</div>`;

            const createdAtStr = getLocalISODate(new Date(habit.createdAt));

            for (let i = 1; i <= daysInMonth; i++) {
                const dateObj = new Date(year, month, i);
                const dateKey = getLocalISODate(dateObj);
                
                // Check if day is before creation
                const isBeforeCreation = dateKey < createdAtStr;
                const isFuture = dateKey > todayStr;
                const isChecked = habit.history[dateKey];

                if (isBeforeCreation || isFuture) {
                    rowHTML += `
                        <div class="flex justify-center h-8 rounded-lg items-center cell-disabled opacity-50 cursor-not-allowed" title="${isFuture ? 'Future date' : 'Before creation'}">
                            <span class="w-1.5 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700"></span>
                        </div>
                    `;
                } else {
                    rowHTML += `
                        <div class="flex justify-center">
                            <button onclick="app.toggleCheck('${habit.id}', ${i})" 
                                class="w-8 h-8 rounded-lg flex items-center justify-center transition-all duration-200 
                                ${isChecked ? 'bg-indigo-500 text-white shadow-sm scale-100' : 'bg-slate-50 dark:bg-slate-800 text-transparent hover:bg-slate-200 dark:hover:bg-slate-700 scale-90 hover:scale-100'}">
                                <i data-lucide="check" class="w-5 h-5 stroke-[3]"></i>
                            </button>
                        </div>
                    `;
                }
            }

            // Smart Rate Calculation
            const percent = this.calculateCompletionRate(habit, daysInMonth, year, month);
            const percentColor = percent > 75 ? 'text-green-600 dark:text-green-400' : (percent > 40 ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500');
            rowHTML += `<div class="text-sm font-bold ${percentColor} text-center">${percent}%</div>`;

            // Streak Calculation
            const streak = this.calculateStreak(habit);
            const hasStreak = streak > 0;
            rowHTML += `
                <div class="flex justify-center items-center gap-1 font-bold text-sm ${hasStreak ? 'text-orange-500' : 'text-slate-300 dark:text-slate-600'}">
                    ${streak} <i data-lucide="flame" class="w-3.5 h-3.5 ${hasStreak ? 'fill-orange-500 fire-icon' : ''}"></i>
                </div>
            `;

            rowHTML += `
                <div class="flex justify-center">
                    <button onclick="app.deleteHabit('${habit.id}')" class="text-slate-300 dark:text-slate-600 hover:text-red-500 dark:hover:text-red-400 p-2 rounded hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
                        <i data-lucide="trash-2" class="w-4 h-4"></i>
                    </button>
                </div>
            `;

            row.innerHTML = rowHTML;
            gridBody.appendChild(row);
        });

        lucide.createIcons();
        this.calculateStats();
    },

    getStatsData() {
        if (this.data.habits.length === 0) return { labels: [], dataPoints: [], overallPercentage: 0, topHabit: null };
        
        const year = this.data.currentDate.getFullYear();
        const month = this.data.currentDate.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        
        const labels = [];
        const dataPoints = [];
        let totalRateSum = 0;
        let activeHabitCount = 0;

        for (let i = 1; i <= daysInMonth; i++) {
            labels.push(i.toString());
            const dateKey = getLocalISODate(new Date(year, month, i));
            
            let dailyTotal = 0;
            let habitsActiveToday = 0;

            this.data.habits.forEach(h => {
                    const createdStr = getLocalISODate(new Date(h.createdAt));
                    // If habit existed on this specific day in history
                    if (dateKey >= createdStr) {
                        habitsActiveToday++;
                        if (h.history[dateKey]) dailyTotal++;
                    }
            });

            // Avoid division by zero
            const dailyAvg = habitsActiveToday > 0 ? Math.round((dailyTotal / habitsActiveToday) * 100) : 0;
            dataPoints.push(dailyAvg);
        }

        // Overall Percentage = Average of individual Habit Rates
        this.data.habits.forEach(h => {
            totalRateSum += this.calculateCompletionRate(h, daysInMonth, year, month);
            activeHabitCount++;
        });

        // Top Streak
        const performances = this.data.habits.map(h => {
            return { name: h.name, streak: this.calculateStreak(h) };
        }).sort((a,b) => b.streak - a.streak);

        const overallPercentage = activeHabitCount > 0 ? Math.round(totalRateSum / activeHabitCount) : 0;

        return { labels, dataPoints, overallPercentage, topHabit: performances[0] };
    },

    calculateStats() {
        const stats = this.getStatsData();

        const topHabitEl = document.getElementById('top-habit-display');
        if (stats.topHabit && stats.topHabit.streak > 0) {
            topHabitEl.textContent = `${stats.topHabit.name} (${stats.topHabit.streak} days)`;
            topHabitEl.className = "font-semibold text-slate-800 dark:text-white text-lg truncate";
        } else {
            topHabitEl.textContent = "No streaks yet";
            topHabitEl.className = "font-medium text-slate-400 dark:text-slate-500 text-lg truncate italic";
        }

        document.getElementById('total-progress-text').textContent = `${stats.overallPercentage}%`;

        if (this.charts.line) {
            this.charts.line.data.labels = stats.labels;
            this.charts.line.data.datasets[0].data = stats.dataPoints;
            this.charts.line.update();
        }

        if (this.charts.donut) {
            this.charts.donut.data.datasets[0].data = [stats.overallPercentage, 100 - stats.overallPercentage];
            this.charts.donut.update();
        }
    },

    initCharts() {
        const isDark = this.data.theme === 'dark';
        const gridColor = isDark ? '#334155' : '#f1f5f9';
        const textColor = isDark ? '#94a3b8' : '#64748b';

        const ctxLine = document.getElementById('mainChart').getContext('2d');
        this.charts.line = new Chart(ctxLine, {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: 'Daily Completion',
                    data: [],
                    borderColor: CONFIG.colors.primary,
                    backgroundColor: CONFIG.colors.primaryLight,
                    borderWidth: 2,
                    tension: 0.4,
                    fill: true,
                    pointRadius: 2,
                    pointHoverRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    y: { 
                        beginAtZero: true, 
                        max: 100, 
                        grid: { color: gridColor },
                        ticks: { font: { family: 'Inter', size: 10 }, color: textColor }
                    },
                    x: { 
                        grid: { display: false },
                        ticks: { font: { family: 'Inter', size: 10 }, maxTicksLimit: 12, color: textColor }
                    }
                }
            }
        });

        const ctxDonut = document.getElementById('donutChart').getContext('2d');
        this.charts.donut = new Chart(ctxDonut, {
            type: 'doughnut',
            data: {
                labels: ['Done', 'Left'],
                datasets: [{
                    data: [0, 100],
                    backgroundColor: [CONFIG.colors.primary, isDark ? CONFIG.colors.emptyDark : CONFIG.colors.empty],
                    borderWidth: 0,
                    cutout: '80%'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { tooltip: { enabled: false }, legend: { display: false } },
                animation: { animateScale: true, animateRotate: true }
            }
        });
    }
};

document.addEventListener('DOMContentLoaded', () => app.init());