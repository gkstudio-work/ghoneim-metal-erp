# موديولات GHONEIM METAL ERP

كل موديول له ملفاته وشاشاته. أي وكيل يشتغل في موديول يلمس ملفاته هو بس،
والشاشة «الموديولات» في البرنامج (`#/modules`) بتعرض نفس القايمة دي مع حالة كل موديول
وعدد حركاته في الدفتر وآخر نشاط فيه.

| # | الموديول | الملفات | الشاشات | الحالة |
|---|----------|---------|---------|--------|
| 1 | المبيعات | `app.js` (أوامر البيع/التسليم/الفواتير/المرتجعات)، `quotes.js` | `#/sales` `#/deliveries` `#/invoices` `#/quotations` `#/returns` | شغال |
| 2 | المشتريات | `app.js` (أوامر الشراء/إذن الاستلام) | `#/purchases` `#/grn` | شغال |
| 3 | المخزون | `logic.js` (الحركات والتقييم FIFO)، `stocktake.js` | `#/items` `#/warehouses` `#/transfer` `#/stocktake` `#/damage` `#/movements` | شغال |
| 4 | الإنتاج | `app.js` (أوامر التشغيل والمراحل) | `#/prodorders` `#/production` `#/stages` `#/labor` `#/prodreports` | شغال |
| 5 | الحسابات والفلوس | `logic.js` (الأرصدة)، `cheques.js`، `aging.js` | `#/accounts` `#/collect` `#/pay` `#/acctransfer` `#/expenses` `#/assets` `#/moves` `#/reconcile` | شغال |
| 6 | الشركاء | `app.js` (شاشات الشراكة والقسمة 50:50) | `#/partnerCalc` `#/ghoneimShare` `#/partnerAcc` | شغال |
| 7 | التقارير | `app.js` (التقارير واليومية)، `aging.js` | `#/reports` `#/dayreport` `#/insights` `#/truecost` | شغال |
| 8 | التنبيهات | `alerts.js`، `audit.js` | `#/alerts` `#/auditcheck` | شغال |
| 9 | المستخدمون والصلاحيات | `users.js`، `roles.js`، `perm.js`، `rolefix.js` | `#/users` `#/roles` | شغال |
| 10 | المزامنة والنسخ الاحتياطي | `sync.js`، `backup.js`، `cloudbackup.js` | `#/settings` | **تحت التجهيز** — النسخ والاسترجاع شغالين، المزامنة بين جهازين لسه تحت التجربة |
| 11 | الطباعة والإكسل | `app.js` (`printDoc` / `xlsx`) | زر الطباعة في كل مستند | شغال |

| 12 | التيم (الشركة الافتراضية) | `team.js` (القايمة والحالة)، `team-3d.js` (المشهد ثلاثي الأبعاد)، `team-screen.js` (الشاشة)، `three.min.js` (مكتبة three.js محلية) | `#/team` | شغال |
| 13 | البلاستيك (مفتاح البوتاجاز) | `plastics.js` (التشغيلات، تكلفة المفتاح، التوزيع)، `plastics-screen.js` (الشاشة) | `#/plastics` `#/plastics/runs` `#/plastics/mould` `#/plastics/partners` | شغال — تصنيع عند الغير وتوزيع ربح |

## قواعد الشغل بين الوكلاء
- `logic.js` قلب الحسابات (FIFO، الأرصدة، الضريبة). أي تغيير فيه لازم يعدّي كل الاختبارات في `tests/`.
- `app.js` فيه الشاشات كلها — أي وكيل بيشتغل في موديول بيلف على الشاشات بتاعته بس.
- أي موديول جديد يتضاف في: `bundle.py` (MODULES)، `NAV`، خريطة المسارات في `app.js`، والجدول فوق.
- أي موديول مش موصول بالكامل يتحط «تحت التجهيز» هنا وفي شاشة الموديولات — ممنوع يبان شغال وهو مش موصول.
- **البلاستيك شركة جوه نفس المجموعة، مش برنامج تاني**: شاشته وحدته في `plastics.js` + `plastics-screen.js`، ودفتره هو دفتر الشركة اللي اسمها نوعها `plastics`. أي حد يشتغل على البلاستيك مايلمسش شاشات أو حسابات الشركات التانية.

## أصول 3D (assets/team)
- موديلات GLB من Kenney (CC0): شخصيات mini-characters فيها idle/walk/sit، وأثاث furniture-kit.
- لازم `assets/team/*.glb` + `assets/team/Textures/colormap.png` تتحمّل مع الصفحة، ومفيش CDN.
- `GLTFLoader.js` و`SkeletonUtils.js` (three r147) محمّلين من الريبو قبل الباندل.
