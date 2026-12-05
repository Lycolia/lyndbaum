#-------------------------------------------------------------------------------
# 月別の記事一覧モジュール
#-------------------------------------------------------------------------------
sub {
	my $self = shift;
	my $name = shift;
	my $ROBJ = $self->{ROBJ};
	my $DB   = $self->{DB};

	my $h = {
		flag     => { enable => 1 },
		cols     => [ 'yyyymmdd' ]
	};
	if ($self->{blog}->{separate_blog}) {
		$h->{match} = { priority => 0 };
	}
	my $ary = $DB->select("art", $h);

	my %yyyymm;
	my %ymd;
	foreach(@$ary) {
		$yyyymm{ substr($_->{yyyymmdd},0,6) }++;
		$ymd{ $_->{yyyymmdd} }++;
	}

	# 日ごとの件数（設定show_dayのときだけ）。月ごとに、新しい順に並べる
	my %days;
	if ($self->load_plgset($name, 'show_day')) {
		foreach(sort {$b <=> $a} keys(%ymd)) {
			push(@{ $days{ substr($_,0,6) } ||= [] }, {
				yyyymmdd => $_,
				mon   => substr($_,4,2),
				day   => substr($_,6,2),
				count => $ymd{$_}
			});
		}
	}

	my @yyyymm = sort {$b <=> $a} keys(%yyyymm);
	@yyyymm = map {
		{yyyymm => $_,
		 year => substr($_,0,4),
		 mon  => substr($_,4,2),
		 count => $yyyymm{$_},
		 days  => $days{$_} }
	} @yyyymm;

	# スケルトンの実行
	$self->update_plgset($name, 'html', $ROBJ->call('_format/month_list', $name, \@yyyymm));
	return 0;
}

