import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function addDays(dateKey, n) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    date.setDate(date.getDate() + n);
    return toDateKey(date);
}

async function seedHabitData(page) {
    await page.evaluate(() => {
        const toDateKey = (date) => {
            const y = date.getFullYear();
            const m = String(date.getMonth() + 1).padStart(2, '0');
            const d = String(date.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
        };

        const addDays = (dateKey, n) => {
            const [y, m, d] = dateKey.split('-').map(Number);
            const date = new Date(y, m - 1, d);
            date.setDate(date.getDate() + n);
            return toDateKey(date);
        };

        // Set up habits in settings
        const settings = {
            focusMinutes: 25,
            breakMinutes: 5,
            habitName: '',
            habits: ['運動', '閱讀', '冥想'],
            morningQs: ['我感謝'],
            eveningQs: ['今日亮點', '我今天學到了什麼？', '我想記住今天的什麼？'],
            focusLock: false,
            showRollover: true,
            routines: [],
            autoLoop: false,
            reminderEnabled: false,
            reminderTime: '20:00',
            focusStyle: 'tree'
        };
        localStorage.setItem('pp:settings', JSON.stringify(settings));

        const today = toDateKey(new Date());
        
        // Create 30 days of data
        for (let i = -29; i <= 0; i++) {
            const dayKey = addDays(today, i);
            const day = {
                tasks: Array(5).fill(null).map(() => ({ text: '', target: null, done: 0, actual: null, completed: false })),
                blocks: [],
                answers: {},
                mood: null,
                score: null,
                habit: false,
                habitsDone: {}
            };

            // 運動：連續 7 天 (今天往回)
            if (i >= -6 && i <= 0) {
                day.habitsDone['運動'] = true;
            } else if (i >= -16 && i <= -10) {
                day.habitsDone['運動'] = true;
            } else if (i >= -25 && i <= -18) {
                day.habitsDone['運動'] = true;
            }

            // 閱讀：每隔一天
            if (Math.abs(i) % 2 === 0) {
                day.habitsDone['閱讀'] = true;
            }

            // 冥想：前 10 天每天做，然後停止
            if (i >= -29 && i <= -20) {
                day.habitsDone['冥想'] = true;
            }

            localStorage.setItem(`pp:day:${dayKey}`, JSON.stringify(day));
        }
    });
}

(async () => {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
        viewport: { width: 1200, height: 900 },
        deviceScaleFactor: 2
    });
    const page = await context.newPage();

    try {
        // Navigate to the app
        console.log('Opening app...');
        await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
        await page.waitForTimeout(1000);

        // Seed data
        console.log('Seeding habit data...');
        await seedHabitData(page);
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForTimeout(2000);

        // Navigate to the week view to see habits
        console.log('Navigating to week view...');
        // Look for the week navigation button (週 tab)
        const weekButton = page.locator('text=週').first();
        if (await weekButton.isVisible()) {
            await weekButton.click();
            await page.waitForTimeout(2000);
            console.log('✓ Clicked week tab');
        }

        // Wait for habit table to load
        await page.waitForSelector('.hw-table', { timeout: 5000 }).catch(() => {
            console.log('Warning: .hw-table not found');
        });

        // Scroll to habits section if needed
        const habitSection = page.locator('.hw-table').first();
        const habitLabel = page.locator('text=一週檢視').first();
        
        if (await habitLabel.isVisible()) {
            await habitLabel.scrollIntoViewIfNeeded();
            await page.waitForTimeout(500);
            console.log('✓ Found habits section');
        }

        // Take full page screenshot
        console.log('Taking full page screenshot...');
        await page.screenshot({
            path: join(__dirname, 'habit-stats-screenshot.png'),
            fullPage: true
        });
        console.log('✓ Screenshot saved to habit-stats-screenshot.png');

        // Also capture just the habit table if visible
        if (await habitSection.isVisible()) {
            await habitSection.screenshot({
                path: join(__dirname, 'habit-stats-table.png')
            });
            console.log('✓ Table screenshot saved to habit-stats-table.png');
        } else {
            console.log('Warning: Habit table not visible for cropped screenshot');
        }

    } catch (error) {
        console.error('Error:', error);
    } finally {
        await browser.close();
    }
})();
