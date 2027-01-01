/* global newsfeedPages */

Module.register("newsfeed", {
	// Default module config.
	defaults: {
		feeds: [
			{
				title: "New York Times",
				url: "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml",
				encoding: "UTF-8" //ISO-8859-1
			}
		],
		showAsList: false,
		showSourceTitle: true,
		showPublishDate: true,
		broadcastNewsFeeds: true,
		broadcastNewsUpdates: true,
		showDescription: false,
		showTitleAsUrl: false,
		wrapTitle: true,
		wrapDescription: true,
		truncDescription: true,
		lengthDescription: 400,
		descriptionLines: 0, // 0 = whole text at once; otherwise the most lines shown at once, longer descriptions being split into pages
		hideLoading: false,
		reloadInterval: 5 * 60 * 1000, // every 5 minutes
		updateInterval: 10 * 1000,
		animationSpeed: 2.5 * 1000,
		maxNewsItems: 0, // 0 for unlimited
		ignoreOldItems: false,
		ignoreOlderThan: 24 * 60 * 60 * 1000, // 1 day
		removeStartTags: "",
		removeEndTags: "",
		startTags: [],
		endTags: [],
		prohibitedWords: [],
		scrollLength: 500,
		logFeedWarnings: false,
		dangerouslyDisableAutoEscaping: false
	},

	getUrlPrefix (item) {
		if (item.useCorsProxy) {
			return `${location.protocol}//${location.host}${config.basePath}cors?url=`;
		} else {
			return "";
		}
	},

	// Define required scripts.
	getScripts () {
		return ["moment.js", this.file("pages.js")];
	},

	//Define required styles.
	getStyles () {
		return ["newsfeed.css"];
	},

	// Define required translations.
	getTranslations () {
		// The translations for the default modules are defined in the core translation files.
		// Therefore we can just return false. Otherwise we should have returned a dictionary.
		// If you're trying to build your own module including translations, check out the documentation.
		return false;
	},

	// Define start sequence.
	start () {
		Log.info(`Starting module: ${this.name}`);

		// Set locale.
		moment.locale(config.language);

		this.newsItems = [];
		this.loaded = false;
		this.error = null;
		this.activeItem = 0;
		this.scrollPosition = 0;
		this.paged = null; // pages of the active item, see getPaged()

		this.registerFeeds();

		this.isShowingDescription = this.config.showDescription;
	},

	// Override socket notification handler.
	socketNotificationReceived (notification, payload) {
		if (notification === "NEWS_ITEMS") {
			this.generateFeed(payload);

			if (!this.loaded) {
				if (this.config.hideLoading) {
					this.show();
				}
				this.scheduleUpdateInterval();
			}

			this.loaded = true;
			this.error = null;
		} else if (notification === "NEWSFEED_ERROR") {
			this.error = this.translate(payload.error_type);
			// One feed down does not hide the news of the others: the display goes on as it is
			if (this.newsItems.length === 0) this.scheduleUpdateInterval();
		}
	},

	//Override fetching of template name
	getTemplate () {
		if (this.config.feedUrl) {
			return "oldconfig.njk";
		} else if (this.config.showFullArticle) {
			return "fullarticle.njk";
		}
		return "newsfeed.njk";
	},

	// Override to put the source on the last line of the text when there is room
	async getDom () {
		const dom = await this._super();
		this.placeFooter(dom);
		return dom;
	},

	/**
	 * Puts the source and the age on the last line of the text if they do not touch it, measured on an invisible copy.
	 * @param {HTMLElement} dom The content about to be shown.
	 */
	placeFooter (dom) {
		const content = document.querySelector(`#${this.identifier} .module-content`);
		if (!content || !dom.querySelector(".newsfeed-footer")) return;

		const probe = dom.cloneNode(true);
		probe.style.visibility = "hidden";
		content.appendChild(probe);
		const footer = probe.querySelector(".newsfeed-footer");
		const text = footer.previousElementSibling;
		const rectsOf = (element) => {
			const range = document.createRange();
			range.selectNodeContents(element);
			return [...range.getClientRects()].filter((rect) => rect.width > 1);
		};
		const footerRects = rectsOf(footer);
		const left = Math.min(...footerRects.map((rect) => rect.left)) - 20;
		const top = text.getBoundingClientRect().bottom - footer.offsetHeight;
		const free = rectsOf(text).every((rect) => rect.right <= left || rect.bottom <= top);
		// One line of source only: more would climb over the text
		const oneLine = footerRects.every((rect) => rect.bottom > footerRects[0].top && rect.top < footerRects[0].bottom);
		probe.remove();
		if (free && oneLine) dom.querySelector(".newsfeed-footer").parentElement.classList.add("newsfeed-same-line");
	},

	//Override template data and return whats used for the current template
	getTemplateData () {
		if (this.activeItem >= this.newsItems.length) {
			this.activeItem = 0;
		}
		this.activeItemCount = this.newsItems.length;
		// this.config.showFullArticle is a run-time configuration, triggered by optional notifications
		if (this.config.showFullArticle) {
			this.activeItemHash = this.newsItems[this.activeItem]?.hash;
			return {
				url: this.getActiveItemURL()
			};
		}
		if (this.error && this.newsItems.length === 0) {
			this.activeItemHash = undefined;
			return {
				error: this.error
			};
		}
		if (this.newsItems.length === 0) {
			this.activeItemHash = undefined;
			return {
				empty: true
			};
		}

		const item = this.newsItems[this.activeItem];
		this.activeItemHash = item.hash;

		const items = this.newsItems.map(function (item) {
			item.publishDate = moment(new Date(item.pubdate)).fromNow();
			return item;
		});

		return {
			loaded: true,
			config: this.config,
			sourceTitle: item.sourceTitle,
			publishDate: moment(new Date(item.pubdate)).fromNow(),
			title: item.title,
			url: this.getActiveItemURL(),
			description: item.description,
			paged: this.getPaged(),
			items: items
		};
	},

	/**
	 * Tells whether long descriptions are split into pages.
	 * @returns {boolean} True if they are.
	 */
	isPaging () {
		return this.config.descriptionLines > 0 && this.config.showDescription && !this.config.showAsList;
	},

	/**
	 * Returns the pages of the active item, measured once per item in the space the module really has.
	 * @returns {object|null} The pages, their durations and the index of the current one; null without paging.
	 */
	getPaged () {
		const item = this.newsItems[this.activeItem];
		if (!this.isPaging() || !item) return null;
		if (this.paged?.hash !== item.hash) {
			const { pages, height } = this.measurePages(item.paragraphs);
			this.paged = { hash: item.hash, pages, height, durations: newsfeedPages.pageDurations(pages, this.config.updateInterval), index: 0 };
		}
		return this.paged;
	},

	/**
	 * Splits paragraphs into pages, using an invisible copy of the description placed in the module.
	 * @param {object[]} paragraphs The paragraphs of the item.
	 * @returns {{pages: object[][], height: number}} The pages, and the height of the tallest one: the title stays in place.
	 */
	measurePages (paragraphs) {
		const content = document.querySelector(`#${this.identifier} .module-content`);
		if (!content) return { pages: [paragraphs], height: 0 };

		const probe = document.createElement("div");
		probe.className = "newsfeed-desc small light";
		probe.style.visibility = "hidden";
		content.appendChild(probe);
		const maxHeight = this.config.descriptionLines * parseFloat(getComputedStyle(probe).lineHeight) + 1;

		const fits = (blocks) => {
			// Same content as in newsfeed.njk: the paragraphs follow one another on the same line.
			probe.replaceChildren(...blocks.flatMap(({ heading, text }) => {
				const title = document.createElement("span");
				title.className = "newsfeed-heading bright bold";
				title.textContent = heading ? `${heading} :` : "";
				return [title, ` ${text} `];
			}));
			return probe.offsetHeight <= maxHeight;
		};
		const pages = newsfeedPages.toPages(paragraphs, fits);
		const height = Math.max(...pages.map((page) => {
			fits(page);
			return probe.offsetHeight;
		}));
		probe.remove();
		return { pages, height };
	},

	getActiveItemURL () {
		const item = this.newsItems[this.activeItem];
		if (item) {
			return typeof item.url === "string" ? this.getUrlPrefix(item) + item.url : this.getUrlPrefix(item) + item.url.href;
		} else {
			return "";
		}
	},

	/**
	 * Registers the feeds to be used by the backend.
	 */
	registerFeeds () {
		for (let feed of this.config.feeds) {
			this.sendSocketNotification("ADD_FEED", {
				feed: feed,
				config: this.config
			});
		}
	},

	/**
	 * Gets a feed property by name
	 * @param {object} feed A feed object.
	 * @param {string} property The name of the property.
	 * @returns {string} The value of the specified property for the feed.
	 */
	getFeedProperty (feed, property) {
		let res = this.config[property];
		const f = this.config.feeds.find((feedItem) => feedItem.url === feed);
		if (f && f[property]) res = f[property];
		return res;
	},

	/**
	 * Generate an ordered list of items for this configured module.
	 * @param {object} feeds An object with feeds returned by the node helper.
	 */
	generateFeed (feeds) {
		let newsItems = [];
		for (let feed in feeds) {
			const feedItems = feeds[feed];
			if (this.subscribedToFeed(feed)) {
				for (let item of feedItems) {
					item.sourceTitle = this.titleForFeed(feed);
					if (!(this.getFeedProperty(feed, "ignoreOldItems") && Date.now() - new Date(item.pubdate) > this.getFeedProperty(feed, "ignoreOlderThan"))) {
						newsItems.push(item);
					}
				}
			}
		}
		newsItems.sort(function (a, b) {
			const dateA = new Date(a.pubdate);
			const dateB = new Date(b.pubdate);
			return dateB - dateA;
		});

		if (this.config.maxNewsItems > 0) {
			newsItems = newsItems.slice(0, this.config.maxNewsItems);
		}

		if (this.config.prohibitedWords.length > 0) {
			newsItems = newsItems.filter(function (item) {
				for (let word of this.config.prohibitedWords) {
					if (item.title.toLowerCase().indexOf(word.toLowerCase()) > -1) {
						return false;
					}
				}
				return true;
			}, this);
		}
		newsItems.forEach((item) => {
			//Remove selected tags from the beginning of rss feed items (title or description)
			if (this.config.removeStartTags === "title" || this.config.removeStartTags === "both") {
				item.title = this.removeTags(item.title, this.config.startTags, "start");
			}

			if (this.isShowingDescription && (this.config.removeStartTags === "description" || this.config.removeStartTags === "both")) {
				this.removeDescriptionTags(item, this.config.startTags, "start");
			}

			//Remove selected tags from the end of rss feed items (title or description)
			if (this.config.removeEndTags) {
				item.title = this.removeTags(item.title, this.config.endTags, "end");
				if (this.isShowingDescription) {
					this.removeDescriptionTags(item, this.config.endTags, "end");
				}
			}
		});

		// get updated news items and broadcast them
		const updatedItems = [];
		newsItems.forEach((value) => {
			if (this.newsItems.findIndex((value1) => value1 === value) === -1) {
				// Add item to updated items list
				updatedItems.push(value);
			}
		});

		// check if updated items exist, if so and if we should broadcast these updates, then lets do so
		if (this.config.broadcastNewsUpdates && updatedItems.length > 0) {
			this.sendNotification("NEWS_FEED_UPDATE", { items: updatedItems });
		}

		this.newsItems = newsItems;

		// The item being shown page by page may have moved in the list.
		if (this.paged) {
			const index = newsItems.findIndex((item) => item.hash === this.paged.hash);
			if (index >= 0) this.activeItem = index;
		}
	},

	/**
	 * Removes the given tags from the start or the end of a text, in any order. Spaces and « | » between tags go too.
	 * @param {string} text The text.
	 * @param {string[]} tags The tags to remove.
	 * @param {string} side "start" or "end".
	 * @returns {string} The text without the tags.
	 */
	removeTags (text, tags, side) {
		const atStart = side === "start";
		const isSeparator = (char) => char === "|" || (/\s/).test(char);
		let result = text;
		for (;;) {
			let from = 0;
			let to = result.length;
			while (atStart && from < to && isSeparator(result[from])) from++;
			while (!atStart && to > from && isSeparator(result[to - 1])) to--;
			const trimmed = result.slice(from, to);
			const tag = tags.find((tag) => tag && (atStart ? trimmed.startsWith(tag) : trimmed.endsWith(tag)));
			if (!tag) return result === text ? text : trimmed;
			result = atStart ? trimmed.slice(tag.length) : trimmed.slice(0, -tag.length);
		}
	},

	/**
	 * Removes tags from the description of an item, and from its paragraphs.
	 * @param {object} item The news item.
	 * @param {string[]} tags The tags to remove.
	 * @param {string} side "start" or "end".
	 */
	removeDescriptionTags (item, tags, side) {
		item.description = this.removeTags(item.description, tags, side);
		const paragraph = item.paragraphs?.at(side === "start" ? 0 : -1);
		if (paragraph) {
			const part = side === "start" && paragraph.heading ? "heading" : "text";
			paragraph[part] = this.removeTags(paragraph[part], tags, side);
			if (!paragraph.text) item.paragraphs.splice(item.paragraphs.indexOf(paragraph), 1);
		}
	},

	/**
	 * Check if this module is configured to show this feed.
	 * @param {string} feedUrl Url of the feed to check.
	 * @returns {boolean} True if it is subscribed, false otherwise
	 */
	subscribedToFeed (feedUrl) {
		for (let feed of this.config.feeds) {
			if (feed.url === feedUrl) {
				return true;
			}
		}
		return false;
	},

	/**
	 * Returns title for the specific feed url.
	 * @param {string} feedUrl Url of the feed
	 * @returns {string} The title of the feed
	 */
	titleForFeed (feedUrl) {
		for (let feed of this.config.feeds) {
			if (feed.url === feedUrl) {
				return feed.title || "";
			}
		}
		return "";
	},

	/**
	 * Schedule visual update.
	 */
	scheduleUpdateInterval () {
		this.updateDom(this.config.animationSpeed);

		// Broadcast NewsFeed if needed
		if (this.config.broadcastNewsFeeds) {
			this.sendNotification("NEWS_FEED", { items: this.newsItems });
		}

		// #2638 Clear timer if it already exists
		if (this.timer) clearInterval(this.timer);

		// MMM-Carrousel decides when to go on, see carouselStep()
		if (this.inCarousel) return;

		if (this.isPaging()) {
			this.scheduleNextPage();
			return;
		}

		this.timer = setInterval(() => {

			/*
			 * When animations are enabled, don't update the DOM unless we are actually changing what we are displaying.
			 * (Animating from a headline to itself is unsightly.)
			 * Cases:
			 *
			 * Number of items | Number of items | Display
			 * at last update  |   right now     | Behaviour
			 * ----------------------------------------------------
			 *     0           |      0          | do not update
			 *     0           |     >0          | update
			 *     1           |   0 or >1       | update
			 *     1           |      1          | update only if item details (hash value) changed
			 *    >1           |    any          | update
			 *
			 * (N.B. We set activeItemCount and activeItemHash in getTemplateData().)
			 */
			if (this.newsItems.length > 1 || this.newsItems.length !== this.activeItemCount || this.activeItemHash !== this.newsItems[0]?.hash) {
				this.activeItem++; // this is OK if newsItems.Length==1; getTemplateData will wrap it around
				this.updateDom(this.config.animationSpeed);
			}

			// Broadcast NewsFeed if needed
			if (this.config.broadcastNewsFeeds) {
				this.sendNotification("NEWS_FEED", { items: this.newsItems });
			}
		}, this.config.updateInterval);
	},

	/**
	 * Schedules the next page of the active item or, after its last page, the next item.
	 */
	scheduleNextPage () {
		if (this.activeItem >= this.newsItems.length) this.activeItem = 0;
		const paged = this.getPaged();
		this.timer = setTimeout(() => {
			const shown = this.newsItems[this.activeItem];
			// If the item was replaced meanwhile, the one now at its place is shown from its first page.
			if (paged && shown?.hash === paged.hash) {
				if (paged.index < paged.pages.length - 1) {
					paged.index++;
				} else {
					this.activeItem = (this.activeItem + 1) % this.newsItems.length;
					paged.index = 0;
				}
			}
			// Nothing to animate when the only item has a single page.
			if (this.newsItems.length !== 1 || !paged || paged.pages.length > 1 || shown?.hash !== paged.hash) {
				this.updateDom(this.config.animationSpeed);
			}

			if (this.config.broadcastNewsFeeds) {
				this.sendNotification("NEWS_FEED", { items: this.newsItems });
			}
			this.scheduleNextPage();
		}, paged ? paged.durations[paged.index] : this.config.updateInterval);
	},

	/**
	 * Called by MMM-Carrousel, which shows this module in turn with others: shows the next page, or the next item. Nothing
	 * goes by while the module is hidden, and no item is cut.
	 * @param {boolean} first True when the module comes back to the screen.
	 * @returns {{ms: number, more: boolean}|null} Duration of what is shown, and whether the item has more pages.
	 */
	carouselStep (first) {
		clearInterval(this.timer);
		const before = this.newsItems.findIndex((item) => item.hash === this.activeItemHash);
		const same = this.newsItems[before]?.hash;
		// Nothing shown yet, or the item is gone: the one now at its place comes next.
		if (same && !first && this.isPaging() && this.paged?.hash === same && this.paged.index < this.paged.pages.length - 1) {
			this.activeItem = before;
			this.paged.index++;
		} else {
			if (same) this.activeItem = before + 1;
			if (this.activeItem >= this.newsItems.length) this.activeItem = 0;
			if (this.paged) this.paged.index = 0;
		}
		const item = this.newsItems[this.activeItem];
		const paged = this.getPaged();
		// Nothing to animate when the only item has a single page.
		if (first || item?.hash !== same || paged?.pages.length > 1) this.updateDom(first ? 0 : this.config.animationSpeed);
		if (!item || this.error) return null;
		if (!paged) return { ms: this.config.updateInterval, more: false };
		return { ms: paged.durations[paged.index], more: paged.index < paged.pages.length - 1 };
	},

	resetDescrOrFullArticleAndTimer () {
		this.isShowingDescription = this.config.showDescription;
		this.config.showFullArticle = false;
		this.scrollPosition = 0;
		// reset bottom bar alignment
		document.getElementsByClassName("region bottom bar")[0].classList.remove("newsfeed-fullarticle");
		if (!this.timer) {
			this.scheduleUpdateInterval();
		}
	},

	notificationReceived (notification, payload, sender) {
		const before = this.activeItem;
		if (notification === "MODULE_DOM_CREATED" && this.config.hideLoading) {
			this.hide();
		} else if (notification === "ARTICLE_NEXT") {
			this.activeItem++;
			if (this.activeItem >= this.newsItems.length) {
				this.activeItem = 0;
			}
			this.resetDescrOrFullArticleAndTimer();
			Log.debug(`[newsfeed] going from article #${before} to #${this.activeItem} (of ${this.newsItems.length})`);
			this.updateDom(100);
		} else if (notification === "ARTICLE_PREVIOUS") {
			this.activeItem--;
			if (this.activeItem < 0) {
				this.activeItem = this.newsItems.length - 1;
			}
			this.resetDescrOrFullArticleAndTimer();
			Log.debug(`[newsfeed] going from article #${before} to #${this.activeItem} (of ${this.newsItems.length})`);
			this.updateDom(100);
		}
		// if "more details" is received the first time: show article summary, on second time show full article
		else if (notification === "ARTICLE_MORE_DETAILS") {
			// full article is already showing, so scrolling down
			if (this.config.showFullArticle === true) {
				this.scrollPosition += this.config.scrollLength;
				window.scrollTo(0, this.scrollPosition);
				Log.debug("[newsfeed] scrolling down");
				Log.debug(`[newsfeed] ARTICLE_MORE_DETAILS, scroll position: ${this.config.scrollLength}`);
			} else {
				this.showFullArticle();
			}
		} else if (notification === "ARTICLE_SCROLL_UP") {
			if (this.config.showFullArticle === true) {
				this.scrollPosition -= this.config.scrollLength;
				window.scrollTo(0, this.scrollPosition);
				Log.debug("[newsfeed] scrolling up");
				Log.debug(`[newsfeed] ARTICLE_SCROLL_UP, scroll position: ${this.config.scrollLength}`);
			}
		} else if (notification === "ARTICLE_LESS_DETAILS") {
			this.resetDescrOrFullArticleAndTimer();
			Log.debug("[newsfeed] showing only article titles again");
			this.updateDom(100);
		} else if (notification === "ARTICLE_TOGGLE_FULL") {
			if (this.config.showFullArticle) {
				this.activeItem++;
				this.resetDescrOrFullArticleAndTimer();
			} else {
				this.showFullArticle();
			}
		} else if (notification === "ARTICLE_INFO_REQUEST") {
			this.sendNotification("ARTICLE_INFO_RESPONSE", {
				title: this.newsItems[this.activeItem].title,
				source: this.newsItems[this.activeItem].sourceTitle,
				date: this.newsItems[this.activeItem].pubdate,
				desc: this.newsItems[this.activeItem].description,
				url: this.getActiveItemURL()
			});
		}
	},

	showFullArticle () {
		this.isShowingDescription = !this.isShowingDescription;
		this.config.showFullArticle = !this.isShowingDescription;
		// make bottom bar align to top to allow scrolling
		if (this.config.showFullArticle === true) {
			document.getElementsByClassName("region bottom bar")[0].classList.add("newsfeed-fullarticle");
		}
		clearInterval(this.timer);
		this.timer = null;
		Log.debug(`[newsfeed] showing ${this.isShowingDescription ? "article description" : "full article"}`);
		this.updateDom(100);
	}
});
