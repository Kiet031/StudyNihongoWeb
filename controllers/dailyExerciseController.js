const { createDailyExerciseService } = require('../services/dailyExercise');
const { createGemShopService } = require('../services/gemShop');
const daily = createDailyExerciseService();
const shop = createGemShopService();

const handle = action => async (req, res) => {
    try {
        res.set('Cache-Control', 'private, no-store');
        return res.json(await action(req));
    } catch (error) {
        if (error.name === 'DailyExerciseError') return res.status(error.status).json({ error: error.message });
        if (['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR'].includes(error.code)) {
            console.warn(`Bài tập mỗi ngày: ${error.message}. Hãy chạy lần lượt migrations/2026-12-23_daily_exercises.sql, 2026-12-23_user_jlpt_level.sql, 2026-12-24_gem.sql.`);
            return res.status(503).json({ error: 'Bài tập mỗi ngày chưa sẵn sàng. Hãy quay lại sau.' });
        }
        console.error('Lỗi bài tập mỗi ngày:', error);
        return res.status(500).json({ error: 'Máy chủ chưa xử lý được. Hãy thử lại sau.' });
    }
};

exports.today = handle(req => daily.today({ userId: req.user.id }));
exports.next = handle(req => daily.today({ userId: req.user.id, more: true }));
exports.streak = handle(req => daily.streak({ userId: req.user.id }));
exports.setLevel = handle(req => daily.setLevel({ userId: req.user.id, level: req.body?.level }));
exports.answer = handle(req => daily.answer({
    userId: req.user.id, day: req.body?.day, round: req.body?.round, level: req.body?.level, index: req.body?.index, choice: req.body?.choice, tries: req.body?.tries
}));
exports.shop = handle(req => shop.state({ userId: req.user.id }));
exports.decor = handle(req => shop.decor({ userId: req.user.id }));
exports.buy = handle(req => shop.buy({ userId: req.user.id, id: req.body?.id, owned: req.body?.owned }));
exports.place = handle(req => shop.place({ userId: req.user.id, place: req.body?.place, id: req.body?.id }));
