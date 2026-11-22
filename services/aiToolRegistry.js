const {
    createAiReadService,
    isValidUserId
} = require('./aiReadService');
const { createDictionaryReadService } = require('./dictionaryReadService');

const TOOL_NAMES = Object.freeze([
    'get_my_search_history',
    'get_my_learning_summary',
    'list_my_flashcard_sets',
    'get_my_folder_summary',
    'lookup_dictionary'
]);

class AiToolError extends Error {
    constructor(message, code = 'AI_TOOL_ERROR') {
        super(message);
        this.name = 'AiToolError';
        this.code = code;
    }
}

class AiToolArgumentError extends AiToolError {
    constructor(message) {
        super(message, 'AI_TOOL_ARGUMENT_INVALID');
        this.name = 'AiToolArgumentError';
    }
}

class UnknownAiToolError extends AiToolError {
    constructor() {
        super('The requested AI tool is not in the read-only allowlist.', 'AI_TOOL_NOT_ALLOWED');
        this.name = 'UnknownAiToolError';
    }
}

function asObject(value) {
    if (value === undefined) return {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new AiToolArgumentError('Tool arguments must be an object.');
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
        throw new AiToolArgumentError('Tool arguments must be a plain object.');
    }

    return value;
}

function onlyKeys(value, allowedKeys) {
    const unexpectedKeys = Object.keys(value).filter((key) => !allowedKeys.includes(key));
    if (unexpectedKeys.length > 0) {
        throw new AiToolArgumentError('Tool arguments contain unsupported fields.');
    }
}

function validateEmptyArguments(value) {
    const args = asObject(value);
    onlyKeys(args, []);
    return {};
}

function validateSearchHistoryArguments(value) {
    const args = asObject(value);
    onlyKeys(args, ['limit']);

    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 30)) {
        throw new AiToolArgumentError('Search history limit must be an integer from 1 to 30.');
    }

    return { limit: args.limit === undefined ? 10 : args.limit };
}

function validateFlashcardSetArguments(value) {
    const args = asObject(value);
    onlyKeys(args, ['limit', 'sort']);

    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 50)) {
        throw new AiToolArgumentError('Flashcard set limit must be an integer from 1 to 50.');
    }

    const sort = args.sort === undefined ? 'newest' : args.sort;
    if (!['newest', 'oldest', 'name_asc', 'name_desc'].includes(sort)) {
        throw new AiToolArgumentError('Flashcard set sort is not supported.');
    }

    return {
        limit: args.limit === undefined ? 20 : args.limit,
        sort
    };
}

function validateDictionaryArguments(value) {
    const args = asObject(value);
    onlyKeys(args, ['query']);

    if (typeof args.query !== 'string' || args.query.trim() === '' || args.query.trim().length > 100) {
        throw new AiToolArgumentError('Dictionary query must be 1 to 100 characters.');
    }

    return { query: args.query.trim() };
}

const TOOL_DEFINITIONS = Object.freeze({
    get_my_search_history: Object.freeze({
        declaration: Object.freeze({
            name: 'get_my_search_history',
            description: 'Đọc lịch sử tra cứu của chính người dùng hiện tại.',
            parameters: Object.freeze({
                type: 'object',
                properties: Object.freeze({
                    limit: Object.freeze({
                        type: 'integer',
                        description: 'Số mục muốn lấy, mặc định 10.'
                    })
                })
            })
        }),
        validate: validateSearchHistoryArguments
    }),
    get_my_learning_summary: Object.freeze({
        declaration: Object.freeze({
            name: 'get_my_learning_summary',
            description: 'Đọc tổng quan tiến độ học flashcard và folder của chính người dùng hiện tại.'
        }),
        validate: validateEmptyArguments
    }),
    list_my_flashcard_sets: Object.freeze({
        declaration: Object.freeze({
            name: 'list_my_flashcard_sets',
            description: 'Liệt kê các bộ flashcard thuộc về chính người dùng hiện tại, không trả HTML của thẻ.',
            parameters: Object.freeze({
                type: 'object',
                properties: Object.freeze({
                    limit: Object.freeze({
                        type: 'integer',
                        description: 'Số bộ muốn lấy, mặc định 20.'
                    }),
                    sort: Object.freeze({
                        type: 'string',
                        enum: ['newest', 'oldest', 'name_asc', 'name_desc'],
                        description: 'Cách sắp xếp, mặc định newest.'
                    })
                })
            })
        }),
        validate: validateFlashcardSetArguments
    }),
    get_my_folder_summary: Object.freeze({
        declaration: Object.freeze({
            name: 'get_my_folder_summary',
            description: 'Đọc danh sách folder của chính người dùng hiện tại và số bộ trong từng folder.'
        }),
        validate: validateEmptyArguments
    }),
    lookup_dictionary: Object.freeze({
        declaration: Object.freeze({
            name: 'lookup_dictionary',
            description: 'Tra cứu từ điển bằng dữ liệu có sẵn, chỉ đọc và không enrichment hoặc ghi lịch sử.',
            parameters: Object.freeze({
                type: 'object',
                properties: Object.freeze({
                    query: Object.freeze({
                        type: 'string',
                        description: 'Từ hoặc cụm từ cần tra cứu.'
                    })
                }),
                required: ['query']
            })
        }),
        validate: validateDictionaryArguments
    })
});

const TOOL_DECLARATIONS = Object.freeze(
    TOOL_NAMES.map((name) => TOOL_DEFINITIONS[name].declaration)
);

function createAiToolRegistry({
    db,
    aiReadService = createAiReadService({ db }),
    dictionaryReadService = createDictionaryReadService({ db })
} = {}) {
    const handlers = Object.freeze({
        get_my_search_history: (context) => aiReadService.getMySearchHistory(context),
        get_my_learning_summary: (context) => aiReadService.getMyLearningSummary(context),
        list_my_flashcard_sets: (context) => aiReadService.listMyFlashcardSets(context),
        get_my_folder_summary: (context) => aiReadService.getMyFolderSummary(context),
        lookup_dictionary: (context) => dictionaryReadService.lookupDictionary(context)
    });

    return {
        getToolDeclarations() {
            return TOOL_DECLARATIONS;
        },

        has(name) {
            return Object.prototype.hasOwnProperty.call(TOOL_DEFINITIONS, name);
        },

        validateArguments(name, value) {
            const definition = TOOL_DEFINITIONS[name];
            if (!definition) throw new UnknownAiToolError();
            return definition.validate(value);
        },

        async execute({ name, args, context } = {}) {
            const definition = TOOL_DEFINITIONS[name];
            if (!definition || !Object.prototype.hasOwnProperty.call(handlers, name)) {
                throw new UnknownAiToolError();
            }

            if (!context || !isValidUserId(context.userId)) {
                throw new AiToolError('AI tools require the authenticated user ID.', 'AI_TOOL_CONTEXT_INVALID');
            }

            const normalizedArguments = definition.validate(args);
            return handlers[name]({
                ...context,
                arguments: normalizedArguments
            });
        }
    };
}

module.exports = {
    AiToolArgumentError,
    AiToolError,
    TOOL_DECLARATIONS,
    TOOL_DEFINITIONS,
    TOOL_NAMES,
    UnknownAiToolError,
    createAiToolRegistry
};
