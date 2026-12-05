use strict;
use utf8;
#-------------------------------------------------------------------------------
# 主な操作の中身のテスト（日付で記事を絞る：検索、過去ログ、カレンダー、静的HTMLの書き出し）
#-------------------------------------------------------------------------------
# 実行: prove t/operations_date.t
#
# 画面が出したリンクを取り出して辿り、年・年月・年月日で絞れることを確かめる。
# 静的HTMLの書き出しを使うので、lyndbaum.user.cgiでstatic_exportを有効にして組み立てる。
#
use FindBin;
BEGIN { push(@INC, "$FindBin::Bin/lib", "$FindBin::Bin/../lib"); }
use Test::More;
our $TODO;
use AppTest;
use OpsTest;
use SatsukiApp::adiary ();

binmode(Test::More->builder->$_, ':utf8') foreach (qw(output failure_output todo_output));

my $app = AppTest->new();
{
	open(my $fh, '>', $app->dir . '/lyndbaum.user.cgi') || die "lyndbaum.user.cgi: $!";
	print $fh "<\$v.static_export = 1>\n";
	close($fh);
}
$app->setup()->seed();
my $dir = $app->dir;

# 記事。2025-12-05に6件（1ページは5件なので2ページになる）、ほかの日に1件ずつ
my @arts = (
	(map { [ "日の記事P$_", '2025-12-05', ($_ == 1 ? ('DT') : ()) ] } 1..6),
	[ '日の記事C', '2025-12-02', 'DT' ],
	[ '日の記事D', '2025-11-30' ],
	[ '日の記事E', '2024-03-09' ],
);
foreach (@arts) {
	my ($title, $ymd, @tags) = @$_;
	my $r = $app->post('admin', '', [ %ART, ymd => $ymd, title => $title, body_txt => "本文 [day:20251202]\n", map { (tag_ary => $_) } @tags ]);
	ok(AppTest::is_reload($r), "$title を書ける");
}

# 画面が出したリンクを、AppTestに渡す形にする（AppTestはSCRIPT_NAMEを足して呼ぶ）
my $path = sub {
	my $href = shift;
	$href =~ s/&amp;/&/g;
	$href =~ s{^/lyndbaum\.cgi}{};
	utf8::encode($href);	# 検索の語は、リンクの中でURLエンコードされていない
	return $href;
};
# 絞り込みの欄のリンクの文字を、出た順に取り出す
my $names = sub {
	my ($b, $class) = @_;
	my ($div) = $b =~ m{<div class="narrow \Q$class\E"[^>]*>(.*?)\n\t<div class="(?:narrow |hits)}s;
	return join(' ', ($div // '') =~ m{>([^<>]+)\(\d+\)</a>}g);
};
# 絞り込みの欄から、その文字のリンクを取り出す
my $narrow = sub {
	my ($b, $text) = @_;
	my ($href) = $b =~ m{<a href="([^"]*)"[^>]*>\Q$text\E</a>};
	return $href;
};
# 検索条件の欄の「指定期間」
my $period = sub {
	my ($s) = $_[0] =~ m{<span class="search-caption">指定期間</span> <span class="yyyymm">\s*(.*?の記事)};
	return $s // '';
};
my $titles = sub { join(' ', $_[0] =~ m{class="title">(日の記事\w+)</a>}g) };

#-------------------------------------------------------------------------------
# 検索の「日付で絞り込み」。年→月→日とリンクを辿る
#-------------------------------------------------------------------------------
subtest '日付で絞り込みを年、月、日と辿る' => sub {
	my $b = body($app->get('guest', '?q=' . AppTest::_uri_escape('日の記事')));
	like($b, qr{全<span>9</span>件}, '検索で9件');
	is($names->($b, 'narrow-ymd'), '2025年 2024年', '年が分かれているときは年が出る');

	my $href = $narrow->($b, '2025年(8)');
	ok($href, '2025年のリンクがある');
	$b = body($app->get('guest', $path->($href)));
	like($b, qr{全<span>8</span>件}, "年のリンク（$href）で8件");
	is($period->($b), '2025年の記事', '指定期間は年');
	is($names->($b, 'narrow-ymd'), '12月 11月', '同じ年なら月が出る');

	$href = $narrow->($b, '12月(7)');
	ok($href, '12月のリンクがある');
	$b = body($app->get('guest', $path->($href)));
	like($b, qr{全<span>7</span>件}, "月のリンク（$href）で7件");
	is($period->($b), '2025年12月の記事', '指定期間は年月');
	is($names->($b, 'narrow-ymd'), '5日 2日', '同じ月なら日が出る（新しい順）');

	$href = $narrow->($b, '5日(6)');
	ok($href, '5日のリンクがある');
	like($href, qr{&amp;q=日の記事&amp;}, '日のリンクに検索の語が残っている');
	like($href, qr{&amp;d=20251205$}, '日のリンクのdは8桁で、前のdは残らない');
	$b = body($app->get('guest', $path->($href)));
	like($b, qr{全<span>6</span>件}, "日のリンク（$href）で6件");
	is($period->($b), '2025年12月05日の記事', '指定期間は年月日');
	like($b, qr{<input type="hidden" name="d" value="20251205">}, 'フォームのdも8桁');
	is($names->($b, 'narrow-ymd'), '', '同じ日なら、日付の絞り込みは出ない');
	my @p1 = split(/ /, $titles->($b));
	is(scalar(@p1), 5, '1ページ目は5件');

	# ページ送り
	like($b, qr{\(1/2ページ\)}, '2ページに分かれる');
	my ($next) = $b =~ m{<a href="([^"]*)" class="next-page"};
	ok($next, '次のページのリンクがある');
	like($next, qr{&amp;d=20251205&amp;p=2$}, '次のページのリンクにdが残っている');
	my $b2 = body($app->get('guest', $path->($next)));
	my @p2 = split(/ /, $titles->($b2));
	is(scalar(@p2), 1, "次のページ（$next）に残りの1件が出る");
	is(join(' ', sort(@p1, @p2)), join(' ', map { "日の記事P$_" } 1..6), '2ページで、その日の6件が1回ずつ出る（tmが同じ記事どうしの順は確かめない）');
	is($period->($b2), '2025年12月05日の記事', '次のページでも指定期間は年月日');

	# タグの絞り込みに日付が残る
	$href = $narrow->($b, 'DT(1)');
	ok($href, 'タグの絞り込みのリンクがある');
	$b = body($app->get('guest', $path->($href)));
	like($b, qr{全<span>1</span>件}, "タグのリンク（$href）で1件");
	is($titles->($b), '日の記事P1', 'その日の、そのタグの記事だけが出る');
	is($period->($b), '2025年12月05日の記事', 'タグで絞っても指定期間は残る');
};

#-------------------------------------------------------------------------------
# ?d=yyyymmdd だけのURL。前は検索とは別の画面（古い順に全件、ページ送りなし）だった
#-------------------------------------------------------------------------------
subtest 'd=yyyymmddだけのURL' => sub {
	my $r = $app->get('guest', '?d=20251205');
	my $b = body($r);
	is($r->{status}, 200, 'ステータスは200');
	like($b, qr{<article class="system message search">}, '検索条件の欄が出る');
	is($period->($b), '2025年12月05日の記事', '指定期間は年月日');
	like($b, qr{全<span>6</span>件}, '6件');
	like($b, qr{\(1/2ページ\)}, 'ページに分かれる');
	unlike($b, qr{<div class="messages">}, 'メッセージの欄は出ない');
	like($b, qr{<meta name="robots" content="noindex,nofollow">}, '検索エンジンに載せない');

	$r = $app->get('guest', '?d=20251203');
	is($r->{status}, 404, '記事の無い日は404');
	like(body($r), qr{該当する記事がありません}, '無いと知らせる');

	$r = $app->get('guest', '?d=20250231');
	is($r->{status}, 404, '無い日付（2月31日）は404');
	like(body($r), qr{日付（日）の指定が不正です}, '日付が正しくないと知らせる');
	$r = $app->get('guest', '?d=20251300');
	is($r->{status}, 404, '無い月は404');

	# 年、年月は今までどおり
	like(body($app->get('guest', '?d=2024')),   qr{全<span>1</span>件}, '年だけ');
	like(body($app->get('guest', '?d=202511')), qr{全<span>1</span>件}, '年月だけ');

	# tm指定は、検索とは別の画面のまま
	$r = $app->get('guest', '?tm=999999999');
	is($r->{status}, 404, '無いtmは404');
	unlike(body($r), qr{<article class="system message search">}, 'tm指定では検索条件の欄は出ない');
};

#-------------------------------------------------------------------------------
# [day:]記法とカレンダーのリンク
#-------------------------------------------------------------------------------
subtest '[day:]記法とカレンダーのリンクを辿る' => sub {
	my $r = $app->post('admin', 'design/edit', [ action => 'design/edit',
		header_ary => 'deh_login', header_ary => 'deh_title', art_h_ary => 'dea_art-info',
		side_a_ary => 'des_monthlist', side_a_ary => 'des_calendar-ja' ]);
	ok(AppTest::is_reload($r), 'サイドバーに過去ログとカレンダーを置く');

	my $b = body($app->get('guest', '?d=202511'));
	my ($href) = $b =~ m{<a href="([^"]*\?d=20251202)"};
	ok($href, '記事の本文に[day:]のリンクがある');
	$b = body($app->get('guest', $path->($href)));
	is($titles->($b), '日の記事C', "[day:]のリンク（$href）で、その日の記事が出る");
	is($period->($b), '2025年12月02日の記事', '検索条件の欄に日付が出る');

	# カレンダーは表示中の日付の月を出し、その日を選んだ状態にする
	like($b, qr{<td class='calendar-day w2 day-selected'><a href="[^"]*\?d=20251202">2</a></td>}, 'カレンダーで表示中の日が選ばれている');
	($href) = $b =~ m{<td class='calendar-day[^']*'[^>]*><a href="([^"]*\?d=20251205)">5</a></td>};
	ok($href, 'カレンダーに5日のリンクがある');
	$b = body($app->get('guest', $path->($href)));
	like($b, qr{全<span>6</span>件}, "カレンダーのリンク（$href）で6件");
	like($b, qr{<td class='calendar-day w5 day-selected'>}, '辿った先でも、その日が選ばれている');
};

#-------------------------------------------------------------------------------
# 過去ログ（des_monthlist）。設定で日ごとの件数も出す
#-------------------------------------------------------------------------------
subtest '過去ログに日ごとの件数を出す' => sub {
	my $y2025 = sub {
		my ($s) = $_[0] =~ m{(\t<li><details[^>]*><summary class="month-list-year"><a href="[^"]*\?d=2025">.*?\n\t</ul></details></li>\n)}s;
		return $s // '';
	};
	my $set = sub {
		my $r = $app->post('admin', '', { action => 'plugin/plugin_setting', module_name => 'des_monthlist', @_ });
		like($r->{body}, qr/^ret=0$/m, '設定を保存できる');
	};
	my $top = sub { body($app->get('guest', '')) };

	# 設定しないときの出力は、今までと空白まで同じ
	my $plain = <<'HTML';
	<li><details><summary class="month-list-year"><a href="/lyndbaum.cgi?d=2025">2025年</a> <span class="qt">(<span>8</span>)</span></summary>
	<ul id="month-list-2025">
		<li><a href="/lyndbaum.cgi?d=202512">2025年12月</a> <span class="count">(<span>7</span>)</span></li>
		<li><a href="/lyndbaum.cgi?d=202511">2025年11月</a> <span class="count">(<span>1</span>)</span></li>
	</ul></details></li>
HTML
	is($y2025->($top->()), $plain, '設定しないときは、年月まで');
	unlike(body($app->get('admin', 'plugin/plugin_setting&name=des_monthlist')), qr/name="show_day" value="1" checked/, '設定の画面でチェックは外れている');

	# 日ごとの件数を出す
	$set->(show_day => 1);
	like(body($app->get('admin', 'plugin/plugin_setting&name=des_monthlist')), qr/name="show_day" value="1" checked/, '設定の画面に保存した値が出る');
	my $b = $top->();
	is($y2025->($b), <<'HTML', '月が折りたたみになり、中に日と件数が出る');
	<li><details><summary class="month-list-year"><a href="/lyndbaum.cgi?d=2025">2025年</a> <span class="qt">(<span>8</span>)</span></summary>
	<ul id="month-list-2025">
		<li><details><summary class="month-list-month"><a href="/lyndbaum.cgi?d=202512">2025年12月</a> <span class="count">(<span>7</span>)</span></summary>
		<ul id="month-list-202512">
			<li><a href="/lyndbaum.cgi?d=20251205">12月05日</a> <span class="count">(<span>6</span>)</span></li>
			<li><a href="/lyndbaum.cgi?d=20251202">12月02日</a> <span class="count">(<span>1</span>)</span></li>
		</ul></details></li>
		<li><details><summary class="month-list-month"><a href="/lyndbaum.cgi?d=202511">2025年11月</a> <span class="count">(<span>1</span>)</span></summary>
		<ul id="month-list-202511">
			<li><a href="/lyndbaum.cgi?d=20251130">11月30日</a> <span class="count">(<span>1</span>)</span></li>
		</ul></details></li>
	</ul></details></li>
HTML
	is(scalar(() = $b =~ m{<details open><summary class="month-list-month">}g), 1, '開いている月は1つ');
	like($b, qr{<details open><summary class="month-list-year">.*?</summary>\n\t<ul id="month-list-2026">\n\t\t<li><details open><summary class="month-list-month">}s, '開いているのは、一番新しい年の一番新しい月');

	# 日のリンクを辿る
	my ($href) = $b =~ m{<a href="([^"]*)">12月05日</a>};
	ok($href, '12月05日のリンクがある');
	my $b2 = body($app->get('guest', $path->($href)));
	like($b2, qr{全<span>6</span>件}, "日のリンク（$href）で、件数どおりの6件");
	($href) = $b =~ m{<a href="([^"]*)">11月30日</a>};
	$b2 = body($app->get('guest', $path->($href)));
	is($titles->($b2), '日の記事D', "日のリンク（$href）で、その日の記事だけが出る");
	($href) = $b =~ m{<a href="([^"]*)">2025年12月</a>};
	like(body($app->get('guest', $path->($href))), qr{全<span>7</span>件}, "月のリンク（$href）も今までどおり辿れる");

	# 記事が変わると作り直す
	my $r = $app->post('admin', '', { %ART, ymd => '2025-12-20', title => '日の記事N', body_txt => "本文\n" });
	ok(AppTest::is_reload($r), '記事を足す');
	my ($pkey) = $r->{body} =~ m{/0?(\d+)\?edit} ? $1 : ();
	$b = $top->();
	like($b, qr{\?d=20251220">12月20日</a> <span class="count">\(<span>1</span>\)}, '足した日が出る');
	($href) = $b =~ m{<a href="([^"]*)">12月20日</a>};
	$b2 = body($app->get('guest', $path->($href)));
	($pkey) = $b2 =~ m{<article id="art-(\d+)"};
	ok($pkey, "足した記事のpkeyが分かる（$pkey）");

	$r = $app->post('admin', '', { %ART, edit_pkey_int => $pkey, ymd => '2025-12-21', title => '日の記事N', body_txt => "本文\n" });
	ok(AppTest::is_reload($r), '記事の日付を変える');
	$b = $top->();
	unlike($b, qr{\?d=20251220"}, '前の日は消える');
	like($b, qr{\?d=20251221">12月21日</a>}, '変えた日が出る');

	$r = $app->post('admin', '', { action => 'delete', delete_pkey_ary => $pkey, title => '日の記事N' });
	ok(AppTest::is_reload($r), '記事を消す');
	unlike($top->(), qr{\?d=20251221"}, '消した記事の日は消える');

	# ドロップボックスでは、年月まで
	$set->(show_day => 1, select_box => 1);
	$b = $top->();
	like($b, qr{<option value="202512">&emsp;2025年12月 \(7\)</option>}, 'ドロップボックスに年月が出る');
	unlike($b, qr{<option value="\d{8}"}, 'ドロップボックスに日は出ない');

	# 設定を外すと、元に戻る
	$set->();
	is($y2025->($top->()), $plain, '設定を外すと、年月までに戻る');
	$set->(show_day => 1);
};

#-------------------------------------------------------------------------------
# 独自のスケルトンを持つテーマ（lyndbaum）と、ほかのテーマ（satsuki2）。検索の欄は両方のスケルトンにある
#-------------------------------------------------------------------------------
subtest 'テーマを変えても、日まで辿れる' => sub {
	foreach my $theme (qw(lyndbaum/lyndbaum-2col-right satsuki2/satsuki2)) {
		my $r = $app->post('admin', '', { action => 'design/theme', theme => $theme });
		ok(AppTest::is_reload($r), "テーマを $theme にする");
		my $b = body($app->get('guest', ''));
		like($b, qr{/theme/\Q$theme\E/}, "[$theme] そのテーマで出ている");

		# 過去ログの月のリンクから、日付で絞り込みの日のリンクへ
		my ($href) = $b =~ m{<summary class="month-list-month"><a href="([^"]*\?d=202512)">};
		ok($href, "[$theme] 過去ログに月のリンクがある");
		$b = body($app->get('guest', $path->($href)));
		is($names->($b, 'narrow-ymd'), '5日 2日', "[$theme] 月のリンク（$href）の先で、日が出る");
		$href = $narrow->($b, '2日(1)');
		ok($href, "[$theme] 2日のリンクがある");
		$b = body($app->get('guest', $path->($href)));
		is($titles->($b), '日の記事C', "[$theme] 日のリンク（$href）で、その日の記事が出る");
		is($period->($b), '2025年12月02日の記事', "[$theme] 指定期間は年月日");
		like($b, qr{<input type="hidden" name="d" value="20251202">}, "[$theme] フォームのdも8桁");
		unlike($b, qr{<div class="messages">}, "[$theme] メッセージの欄は出ない");
	}
};

#-------------------------------------------------------------------------------
# 4.46のアップデート処理。サイトが持つ写し（デザインのスケルトン、プラグインのファイル）を作り直す
#-------------------------------------------------------------------------------
subtest '日付の絞り込みを足したアップデート（4.46）' => sub {
	my $sys  = "$dir/data/system_config.dat";
	my $snap = $app->snapshot();
	my $edit = sub {	# ファイルの中身を書き換える
		my ($file, $func) = @_;
		die "$file is a symlink" if (-l $file);	# 写しでなければ、元のファイルを書き換えてしまう
		local $_ = read_file($file);
		my $n = $func->();
		open(my $fh, '>:utf8', $file) || die "$file: $!";
		print $fh $_;
		close($fh);
		return $n;
	};
	my $q = '?q=' . AppTest::_uri_escape('日の記事') . '&d=202512';

	# 4.45までの形にする。保存した_main.htmlの写しと、過去ログの雛形と処理の写しを、日を知らない形にする
	my $n = 0;
	foreach my $file (grep { -f $_ } glob("$dir/data/blog/{skel,skel_theme/*}/_main.html")) {
		$n += $edit->($file, sub {
			my $c = 0;
			$c += s/if\(t\.key < 1000000, (int\(substr\(t\.key,4,2\)\) \. '月'), int\(substr\(t\.key,6,2\)\) \. '日'\)/$1/;
			$c += s/if\(ret\.d, '&amp;d=' \. ret\.d, ''\)/if(ret.yyyymm, '&amp;d=' . ret.yyyymm, '')/;
			$c += s/<\@ifexec\(ret\.d, begin\)>/<\@ifexec(ret.yyyymm || ret.day, begin)>/;
			$c += s/name="d" value="<\@ret\.d>"/name="d" value="<\@ret.yyyymm>"/;
			return $c;
		});
	}
	cmp_ok($n, '>=', 4, "保存した_main.htmlを前の形にする（$n か所）");
	is($edit->("$dir/data/blog/skel/_format/month_list.html", sub {
		s/\t<\@ifexec\(ps\.show_day, begin, begin\)>\n.*?\t<\$else>\n(\t\t<li>[^\n]*\n)\t<\$end>\n/$1/s;
	}), 1, '過去ログの雛形の写しを前の形にする');
	is($edit->("$dir/data/blog/func/des_monthlist.pm", sub {
		s/if \(\$self->load_plgset\(\$name, 'show_day'\)\) \{/if (0) {/;
	}), 1, '過去ログの処理の写しを前の形にする');
	like($app->post('admin', '', { action => 'plugin/plugin_setting', module_name => 'des_monthlist', show_day => 1 })->{body}, qr/^ret=0$/m, '設定を保存し直して、過去ログを作り直す');

	my $b = body($app->get('guest', $q));
	is($names->($b, 'narrow-ymd'), '12月 12月', '作った状態の確認：日のリンクが月の表示で出る');
	unlike(body($app->get('guest', '')), qr{month-list-month}, '作った状態の確認：過去ログに日が出ない');

	$edit->($sys, sub { s/^VERSION=.*$/VERSION=4.45/m });
	ok(AppTest::is_reload($app->post('admin', 'system/update', { action => 'system/update' })), 'アップデート処理を行える');
	like(read_file($sys), qr/^VERSION=\Q$SatsukiApp::adiary::DATA_VERSION\E$/m, '版が上がる');

	$b = body($app->get('guest', $q));
	is($names->($b, 'narrow-ymd'), '5日 2日', '日のリンクが日の表示で出る');
	my $href = $narrow->($b, '2日(1)');
	ok($href, '2日のリンクがある');
	$b = body($app->get('guest', $path->($href)));
	is($titles->($b), '日の記事C', "日のリンク（$href）で、その日の記事が出る");
	like($b, qr{<input type="hidden" name="d" value="20251202">}, 'フォームのdも8桁');
	like(body($app->get('guest', '')), qr{<summary class="month-list-month">.*?\?d=20251205">12月05日</a>}s, '過去ログに日が出る（保存してあった設定が効く）');
	$app->restore($snap);
};

#-------------------------------------------------------------------------------
# 静的HTMLの書き出し。日ごとの一覧も作り、日のリンクが繋がる
#-------------------------------------------------------------------------------
subtest '静的HTMLの書き出しで、日ごとの一覧を作る' => sub {
	my $r = $app->post('admin', '', { action => 'mainte/export', file => '90_static', 'static:artlist' => 1, 'static:format' => 1, enable_only => 1, snum => 1 });
	is($r->{status}, 200, '書き出せる');
	my $out = "$dir/pub/static";
	foreach (qw(2025 202512 20251205 20251202 20251130 20240309 artlist)) {
		ok(-f "$out/q/$_.html", "q/$_.html ができる");
	}
	my $head = sub { (read_file("$out/q/$_[0].html") =~ m{<article class="system setting">\s*<h1>(.*?)</h1>}s)[0] };
	is($head->('2025'),     '2025年の記事',         '年の一覧の見出し');
	is($head->('202512'),   '2025年12月の記事',     '年月の一覧の見出し');
	is($head->('20251205'), '2025年12月05日の記事', '年月日の一覧の見出し');
	my $day = read_file("$out/q/20251205.html");
	is(scalar(() = $day =~ m{<td class="c" nowrap>2025-12-05</td>}g), 6, '日の一覧に、その日の6件が出る');
	is(scalar(() = $day =~ m{<td class="c" nowrap>}g), 6, 'ほかの日の記事は出ない');

	# 書き出した画面の、日のリンク（過去ログ、カレンダー、[day:]）を辿る
	my @pages = grep { -f $_ } ("$out/q/202512.html", glob("$out/0*.html"));
	cmp_ok(scalar(@pages), '>', 1, '書き出した記事がある');
	my (%seen, @missing);
	foreach my $f (@pages) {
		my ($base) = $f =~ m{^(.*)/};
		foreach my $href (read_file($f) =~ m{href="([^"#]*q/\d{8}\.html)"}g) {
			$seen{$href} = 1;
			if (!-f "$base/$href") { push(@missing, "$f → $href"); }
		}
	}
	cmp_ok(scalar(keys(%seen)), '>=', 2, '日のリンクが出ている（' . join(' ', sort keys(%seen)) . '）');
	is(join("\n", @missing), '', '日のリンクの先のファイルがある');
};

done_testing();
