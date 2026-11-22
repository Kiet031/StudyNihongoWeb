const crypto = require('node:crypto');
const { createAiToolRegistry } = require('./aiToolRegistry');
const { generateSenseiAnswer } = require('./geminiAiSenseiService');
const { normalizeQuestion } = require('./geminiFunctionCallingService');
const { isValidUserId } = require('./aiReadService');
const { classifyQuestion, hasProtectedCue } = require('./aiIntentRouter');
const { planSemanticQuestion } = require('./aiSemanticPlanner');
const { UNAVAILABLE_ANSWER, answerFromCurrentReads } = require('./aiGroundedAnswer');
const { answerSiteHelp } = require('./aiSiteGuide');
const { getCuratedExercise } = require('./aiLearningQuality');
const { parseActionRequest } = require('./aiActionService');
const { parseAdvancedAction } = require('./aiAdvancedActions');
const { detectHistoryInsight, answerHistoryInsight } = require('./aiHistoryInsights');
const { isRecentStudyQuestion, answerRecentStudy } = require('./aiStudyInsights');
const { normalizeForRouting } = require('./aiIntentRouter');

function createRequestId() {
    return crypto.randomUUID();
}

function createAiOrchestrator({
    generateAnswer = generateSenseiAnswer,
    planQuestion = planSemanticQuestion,
    toolRegistryFactory = createAiToolRegistry,
    requestIdFactory = createRequestId,
    recentStudyAnswer = answerRecentStudy,
    historyInsightAnswer = answerHistoryInsight
} = {}) {
    return {
        async askSensei({
            question,
            history = [],
            userId,
            requestId,
            pageKey,
            toolRegistry,
            ...providerOptions
        } = {}) {
            if (!isValidUserId(userId)) {
                throw new Error('AI Sensei requires an authenticated user ID.');
            }

            const cleanQuestion = normalizeQuestion(question);
            const internalRequestId = typeof requestId === 'string' && requestId.trim()
                ? requestId.trim()
                : requestIdFactory();
            const registry = toolRegistry || toolRegistryFactory();
            const foldedQuestion = normalizeForRouting(cleanQuestion);
            const isHowTo = /\b(cach|huong dan|lam sao|chi toi|chi minh)\b/u.test(foldedQuestion);
            if (!isHowTo) {
                const advanced = parseAdvancedAction(cleanQuestion);
                if (advanced?.error) return { answer: advanced.error, intent: 'action_request', dataStatus: 'unavailable', sources: [], requestId: internalRequestId };
                if (advanced?.choice === 'deck_count') return {
                    answer: `Bạn muốn ôn bao nhiêu từ về “${advanced.topic}”? Bạn có thể chọn từ 10 đến 30 từ.`,
                    intent: 'action_request', dataStatus: 'not_required', sources: [], requestId: internalRequestId,
                    countChoice: { topic: advanced.topic, min: 10, max: 30 }
                };
                if (advanced?.type) return {
                    answer: advanced.type === 'create_deck'
                        ? 'Bạn xem qua danh sách từ và nghĩa bên dưới nhé. Sau đó, bạn có thể lưu thành bộ thẻ hoặc tải về máy.'
                        : 'Bạn xem các thay đổi bên dưới nhé. Sensei sẽ làm sau khi bạn xác nhận.',
                    intent: 'action_request', dataStatus: 'not_required', sources: [], requestId: internalRequestId,
                    actionCandidate: advanced
                };
            }
            if (isRecentStudyQuestion(cleanQuestion)) return { ...(await recentStudyAnswer({ userId })), requestId: internalRequestId };
            if (detectHistoryInsight(cleanQuestion)) return { ...(await historyInsightAnswer({ question: cleanQuestion, userId })), requestId: internalRequestId };
            const baselinePlan = classifyQuestion(cleanQuestion);
            let plan = baselinePlan;
            if ((baselinePlan.intent === 'general_learning'
                    && (baselinePlan.routeHint !== 'clear_learning' || hasProtectedCue(cleanQuestion)))
                || ['ambiguous_personal_data', 'dictionary_query_ambiguous'].includes(baselinePlan.reason)) {
                try {
                    const semanticPlan = await planQuestion(cleanQuestion);
                    if (semanticPlan && !(baselinePlan.intent !== 'general_learning' && semanticPlan.intent === 'general_learning' && !semanticPlan.reason)) {
                        plan = semanticPlan;
                    } else if (baselinePlan.intent === 'general_learning') {
                        if (!hasProtectedCue(cleanQuestion)) throw new Error('AI Sensei classifier returned no safe plan.');
                        plan = { intent: 'my_data', reason: 'semantic_unclear' };
                    }
                } catch {
                    if (baselinePlan.intent === 'general_learning') {
                        if (!hasProtectedCue(cleanQuestion)) throw new Error('AI Sensei classifier is unavailable.');
                        plan = { intent: 'my_data', reason: 'semantic_unclear' };
                    }
                    // An uncertain data question keeps its conservative baseline.
                }
            }

            if (plan.intent === 'action_request') {
                const candidate = parseActionRequest(cleanQuestion);
                if (candidate.supported && candidate.type) {
                    const actionCandidate = candidate.type === 'create_folder'
                        ? { type: 'create_folder', folderName: candidate.name }
                        : candidate.type === 'rename_folder'
                            ? { type: 'rename_folder', oldName: candidate.oldName, newName: candidate.newName }
                            : candidate.type === 'add_set_to_folder'
                                ? { type: 'add_set_to_folder', setTitle: candidate.setTitle, folderName: candidate.folderName }
                                : candidate.type === 'delete_folder'
                                    ? { type: 'delete_folder', folderName: candidate.folderName }
                                    : { type: 'delete_set', setTitle: candidate.setTitle };
                    return {
                        answer: candidate.type === 'create_folder'
                            ? 'Bạn xem tên thư mục bên dưới nhé. Nếu đúng tên bạn muốn, hãy bấm **Xác nhận tạo**.'
                            : candidate.type === 'rename_folder'
                                ? 'Bạn xem lại tên cũ và tên mới của thư mục trước khi bấm **Xác nhận đổi tên** nhé.'
                                : candidate.type === 'add_set_to_folder'
                                    ? 'Bạn xem lại tên bộ thẻ và thư mục trước khi bấm **Xác nhận thêm** nhé.'
                                    : 'Bạn xem kỹ những gì sẽ bị xóa bên dưới. Nếu vẫn muốn xóa, hãy nhập lại đúng tên rồi bấm xác nhận.',
                        intent: 'action_request',
                        dataStatus: 'not_required',
                        sources: [],
                        requestId: internalRequestId,
                        actionCandidate
                    };
                }
                return {
                    answer: candidate.reason === 'foreign_account'
                        ? 'Sensei chỉ có thể giúp bạn thay đổi thư mục và bộ thẻ của chính bạn.'
                        : candidate.reason === 'multiple_actions'
                            ? 'Bạn thử tách yêu cầu này thành từng việc một nhé.'
                            : candidate.supported
                                ? candidate.invalidName
                                    ? 'Bạn thử nhập tên ngắn hơn và bỏ dấu < hoặc > nếu có nhé. Tên thư mục dài tối đa 100 ký tự, tên bộ thẻ tối đa 255 ký tự.'
                                    : 'Bạn cho Sensei biết tên bộ thẻ hoặc thư mục muốn sửa nhé. Bạn có thể hỏi “Đổi tên thư mục N5 thành N4” hoặc “Thêm bộ thẻ N5 vào thư mục Ôn tập”.'
                                : 'Sensei chưa làm được việc này. Bạn có thể hỏi cách tự làm trên Nihongo, hoặc nêu rõ tên bộ thẻ hay thư mục bạn muốn thay đổi.',
                    intent: 'action_request',
                    dataStatus: 'not_required',
                    sources: [],
                    requestId: internalRequestId
                };
            }

            if (plan.intent === 'site_help') {
                return answerSiteHelp({ question: cleanQuestion, pageKey, guideTopic: plan.guideTopic, requestId: internalRequestId });
            }

            if (plan.requiredTools?.length) {
                return answerFromCurrentReads({
                    plan,
                    registry,
                    userId,
                    requestId: internalRequestId
                });
            }

            if (plan.reason) {
                const answer = plan.reason === 'study_activity_unavailable'
                    ? 'Sensei chưa biết chắc bạn vừa học bộ thẻ nào. Dấu sao và ngày tạo bộ thẻ không cho biết bạn học bộ đó lúc nào.'
                    : plan.reason === 'foreign_account'
                        ? 'Sensei chỉ xem được thông tin trong tài khoản bạn đang đăng nhập.'
                        : ['history_period_unavailable', 'history_count_unavailable'].includes(plan.reason)
                            ? 'Sensei chưa đếm được theo cách bạn hỏi. Bạn có thể thử hỏi “Hôm qua tôi tra những từ nào?” hoặc “Cho tôi xem các từ đã tra gần đây”.'
                            : plan.reason === 'dictionary_query_ambiguous'
                                ? 'Bạn muốn tra từ nào? Bạn gửi lại từ cần tra cho Sensei nhé.'
                                : ['ambiguous_personal_data', 'semantic_unclear'].includes(plan.reason)
                                    ? 'Bạn muốn xem từ đã tra, bộ thẻ hay tiến độ học? Bạn nói rõ hơn một chút để Sensei tìm đúng nhé.'
                                    : UNAVAILABLE_ANSWER;
                return {
                    answer,
                    intent: plan.intent,
                    dataStatus: 'unavailable',
                    sources: [],
                    requestId: internalRequestId
                };
            }

            const curatedExercise = getCuratedExercise(cleanQuestion);
            if (curatedExercise) {
                return {
                    answer: curatedExercise,
                    intent: 'general_learning',
                    dataStatus: 'not_required',
                    sources: [],
                    requestId: internalRequestId
                };
            }

            // General language-learning questions do not need website tools.
            const noToolRegistry = {
                getToolDeclarations: () => [],
                has: () => false,
                execute: async () => { throw new Error('No website tools are available for this question.'); }
            };
            const result = await generateAnswer({
                ...providerOptions,
                question: cleanQuestion,
                history,
                userId,
                requestId: internalRequestId,
                toolRegistry: noToolRegistry
            });

            return {
                answer: result?.answer || 'Sensei chưa trả lời được câu này. Bạn thử gửi lại nhé.',
                intent: 'general_learning',
                dataStatus: 'not_required',
                sources: [],
                requestId: internalRequestId
            };
        }
    };
}

const defaultAiOrchestrator = createAiOrchestrator();

function askSensei(options) {
    return defaultAiOrchestrator.askSensei(options);
}

module.exports = {
    askSensei,
    createAiOrchestrator,
    createRequestId
};
